// Online room logic: create / join a room by code, then run host or guest.
//   Host  : runs the real simulation (core.step), steers the guest's fighter from their inputs and
//           streams snapshots.
//   Guest : sends inputs, mirrors snapshots. See "Online play" in core.js.
import { S, cleanMap, resolveMap, startMatchSequence, applyRemote, applySnapshot, NETHOOK, resetSnapshotState, removeFighter, trainAttach, trainDetach, setArena } from '../gameCore.js';
import { openTransport, hasRealtime } from './transport.js';
import { isDown } from '../controls.js';
import { displayName } from '../account.js';
import { getMyChar, charOf, CHAR_IDS } from '../characters.js';
import { ITEM_TYPES, ITEM_DEFAULT, ITEM_INTERVAL_MIN, ITEM_INTERVAL_MAX } from '../items.js';
import { bindChat, onRemoteChat, clearChat } from './chat.js';
import { getMeta } from '../meta.js';
const myRt = () => { try { return Math.round(getMeta().rating) || 0; } catch (e) { return 0; } };      // sent to the other players only to scale rating changes: never shown before a match

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
const TIMEOUT_MS = 7000, GRACE_MS = 15000;
/** small "ping" badge (bottom right while online) and the reconnecting banner */
let badgeEl = null, bannerEl = null, badgeTimer = 0;
function netBanner(txt) {
    if (!bannerEl && txt) { bannerEl = document.createElement('div'); bannerEl.style.cssText = 'position:fixed;left:50%;top:64px;transform:translateX(-50%);z-index:9000;padding:8px 14px;border-radius:10px;background:rgba(127,29,29,.92);color:#fff;font:700 13px system-ui,sans-serif;pointer-events:none;'; document.body.appendChild(bannerEl); }
    if (bannerEl) { bannerEl.style.display = txt ? 'block' : 'none'; if (txt) bannerEl.textContent = txt; }
}
function pingBadge() {
    if (!badgeEl) { badgeEl = document.createElement('div'); badgeEl.style.cssText = 'position:fixed;right:10px;bottom:8px;z-index:50;padding:3px 8px;border-radius:8px;background:rgba(15,23,42,.7);color:#e2e8f0;font:600 11px system-ui,sans-serif;pointer-events:none;display:none;'; document.body.appendChild(badgeEl); }
    const on = !!Online.t && Online.status === 'connected' && S.gameState === 'playing';
    badgeEl.style.display = on ? 'block' : 'none';
    if (on) { const r = Online.rtt; badgeEl.textContent = r ? Math.round(r) + ' ms' : 'ping …'; badgeEl.style.color = !r ? '#e2e8f0' : r < 80 ? '#4ade80' : r < 160 ? '#fbbf24' : '#f87171'; }
    if (!Online.t) netBanner('');
}


export function cleanItems(i) {
    i = i || {};
    const types = Array.isArray(i.types) ? ITEM_TYPES.filter(t => i.types.includes(t)) : ITEM_TYPES.slice();
    return { on: !!i.on, types, interval: Math.max(ITEM_INTERVAL_MIN, Math.min(ITEM_INTERVAL_MAX, Math.round(+i.interval) || ITEM_DEFAULT.interval)) };
}
export const defaultSettings = () => ({ duel: false, teams: false, startDamage: 0, stocks: 3, mode: 'stock', timeLimit: 5, map: 'big', hazards: false, noGrap: false, noWalls: false, instantBlow: false, chaos: false, items: cleanItems(ITEM_DEFAULT) });
export const Online = {
    role: null,           // 'host' | 'guest' | null
    code: '',
    status: 'idle',       // idle | waiting | joining | connected | closed
    note: '',
    name: 'Player',
    mode: 'pvp',          // 'pvp' (1v1) | 'lobby' (up to 8)
    viaQueue: false, rankedQ: false, oppRating: 0,
    slot: 1,              // my fighter slot (0 = host)
    myId: '',
    lobby: { members: [], settings: defaultSettings(), started: false },
    cfg: null, trainOn: false, inTrain: false,   // cfg: the running custom match (late spectators get it); trainOn: a friend is in my training
    peerName: 'Opponent',
    t: null,
    lastRecv: 0, rtt: 0,
    onChange: () => {},   // UI refresh
    onLeft: () => {},     // peer left / connection lost
};

let lastHeld = '';
let pingTimer = 0, watchTimer = 0, lobbyTimer = 0;
const TEAMS = ['red', 'blue', 'yellow', 'green'];
const MAX_PLAYERS = 8;

function set(status, note = '') { Online.status = status; Online.note = note; Online.onChange(); }

if (typeof window !== 'undefined') badgeTimer = setInterval(pingBadge, 1000);
function stopTimers() { clearInterval(pingTimer); clearInterval(watchTimer); pingTimer = watchTimer = 0; }


/** ---- common ---- */
let connGen = 0;                                   // every connect attempt takes a number; a slower, older attempt that finishes after you left / pressed again is dropped (fixes join/leave spam)
export const cancelConnect = () => { connGen++; };
export function leaveRoom(notify = true) {
    connGen++;
    if (Online.t) {
        if (notify && Online.role !== 'spectator') Online.t.send({ t: 'leave', id: Online.myId });
        Online.t.close();
    }
    Online.t = null; Online.role = null; Online.code = ''; stopTimers(); bindChat(null);
    NETHOOK.send = null; S.online = null; S.opponentName = null; S.spectating = false; lastHeld = ''; Online.cfg = null; Online.trainOn = false; Online.inTrain = false;
    Online.lobby = { members: [], settings: defaultSettings(), started: false }; Online.slot = 1; clearInterval(lobbyTimer);
    set('idle');
}

function watch() {
    Online.lastRecv = performance.now();
    watchTimer = setInterval(() => {
        if (Online.status !== 'connected' || (Online.role === 'host' && (Online.mode === 'lobby' || Online.mode === 'train'))) return;
        const lost = performance.now() - Online.lastRecv;
        if (lost > TIMEOUT_MS + GRACE_MS) { netBanner(''); const cb = Online.onLeft; leaveRoom(false); set('closed', 'Connection lost'); cb('Connection lost'); }
        else if (lost > TIMEOUT_MS) netBanner('Connection lost, reconnecting… ' + Math.max(0, Math.ceil((TIMEOUT_MS + GRACE_MS - lost) / 1000)) + 's');   // the link may come back by itself: keep the match for a while
        else netBanner('');
    }, 1000);
}

/** ---- host ---- */
export async function hostRoom(code, mode = 'pvp') {
    leaveRoom(false);
    NETHOOK.fast = () => { const i = Online.t && Online.t.info; return !!i && (i.mode === 'p2p' || i.mode === 'local'); };
    Online.name = displayName(); Online.mode = mode; Online.viaQueue = false; Online.rankedQ = false;
    Online.role = 'host'; Online.code = code || newCode();
    set('waiting', 'Opening room…');
    const my = ++connGen; let tt;
    try { tt = await openTransport(Online.code); } catch (e) { if (my === connGen) { Online.role = null; set('closed', e.message); } return false; }
    if (my !== connGen) { try { tt.close(); } catch (e) { /* stale */ } return false; }
    Online.t = tt;
    const t = Online.t;
    if (t.enableRtc) t.enableRtc('host');
    t.onmessage = (m) => {
        Online.lastRecv = performance.now();
        switch (m.t) {
            case 'hello':
                if (Online.mode === 'lobby') { lobbyHello(m); break; }
                if (Online.mode === 'train') {                       // a party member joins my training: they take over the dummy
                    if (Online.trainOn) { t.send({ t: 'full', to: m.id }); break; }
                    Online.trainOn = true; Online.peerName = (m.name || 'Guest').slice(0, 20); trainAttach(Online.peerName, m.char);
                    NETHOOK.send = (snap) => Online.t && Online.t.send({ t: 'snap', s: snap });
                    t.send({ t: 'welcome', name: Online.name, mode: 'pvp', to: m.id, slot: 1, char: getMyChar() });
                    t.send({ t: 'start', to: m.id, name: Online.name, train: { arena: S.arena, theme: S.theme, hz: !!S.hazards } });
                    set('connected', Online.peerName + ' joined your training');
                    break;
                }
                if (Online.status === 'connected') { t.send({ t: 'full', to: m.id }); break; }
                Online.peerName = (m.name || 'Guest').slice(0, 20); S.peerChar = charOf(m.char).id; Online.oppRating = +m.rt || 0;
                t.send({ t: 'welcome', name: Online.name, mode: 'pvp', to: m.id, slot: 1, char: getMyChar(), rt: myRt() });
                set('connected', Online.peerName + ' joined');
                beginMatch();
                break;
            case 'held': case 'act': { const mem = memberOf(m); if (Online.mode === 'lobby') { if (mem) { mem.seen = performance.now(); applyRemote(m, mem.slot); } } else applyRemote(m); break; }
            case 'team': { const mem = memberOf(m); if (mem && !Online.lobby.started && TEAMS.includes(m.team)) { mem.team = m.team; lobbyPush(); } break; }
            case 'rematch': if (Online.mode === 'lobby') { if (Online.lobby.started && S.gameState === 'gameover') beginLobbyMatch(); } else if (Online.status === 'connected') beginMatch(); break;
            case 'leave': {
                if (Online.mode === 'lobby') { const mem = memberOf(m); if (mem) dropMember(mem); break; }
                if (Online.mode === 'train') { if (Online.trainOn) { Online.trainOn = false; NETHOOK.send = null; trainDetach(); set('waiting', 'Your friend left the training'); } break; }
                const cb = Online.onLeft; leaveRoom(false); set('closed', 'Opponent left'); cb('Opponent left'); break;
            }
            case 'spectate': {                                    // someone watches (a party member joining my match): send them what they need to start
                const start = { t: 'start', to: m.id, spec: true, hn: Online.name, gn: Online.peerName };
                if (Online.mode === 'lobby') { if (!Online.cfg) break; start.cfg = Online.cfg; }
                else if (Online.mode !== 'pvp' || Online.status !== 'connected') break;
                t.send(start); break;
            }
            case 'chat': onRemoteChat(m); break;
            case 'ping': { const mem = memberOf(m); if (mem) mem.seen = performance.now(); if (m.ts) t.send({ t: 'pong', to: m.id, ts: m.ts }); if (m.r && Online.mode !== 'lobby') Online.rtt = m.r; break; }
        }
    };
    bindChat((msg) => t.send(msg)); clearChat();
    watch();
    if (mode === 'lobby') {
        Online.lobby = { members: [{ id: 'host', slot: 0, name: Online.name, team: 'red', char: getMyChar(), rt: myRt(), seen: Infinity }], locked: false, settings: defaultSettings(), started: false };
        Online.slot = 0;
        lobbyTimer = setInterval(lobbyTick, 1500);
        set('connected', 'Lobby open. Share the code ' + Online.code);
    } else set('waiting', 'Waiting for a friend. Share the code ' + Online.code);
    return true;
}

// ---------------------------------------------------------------- custom-match lobby (host side)
const memberOf = (m) => Online.lobby.members.find(x => x.id === m.id && x.id !== 'host');
const publicLobby = () => ({ t: 'lobby', settings: Online.lobby.settings, started: Online.lobby.started, members: Online.lobby.members.map(x => ({ slot: x.slot, name: x.name, team: x.team, bot: x.bot || null, char: x.char || 'luminent', rt: x.rt || 0 })), locked: !!Online.lobby.locked });
export function lobbyPush() { if (Online.role === 'host' && Online.mode === 'lobby') { Online.t.send(publicLobby()); Online.onChange(); } }
function lobbyHello(m) {
    const L = Online.lobby;
    let mem = L.members.find(x => x.id === m.id);
    if (!mem) {
        if (L.started) { Online.t.send({ t: 'full', to: m.id, why: 'That match already started' }); return; }
        if (L.members.length >= MAX_PLAYERS) { Online.t.send({ t: 'full', to: m.id, why: 'That lobby is full (8 players)' }); return; }
        if (L.settings.duel && L.members.length >= 2) { Online.t.send({ t: 'full', to: m.id, why: 'That lobby is 1v1 and already has 2 players' }); return; }
        if (L.locked && L.members.length >= (L.cap || 4)) { Online.t.send({ t: 'full', to: m.id, why: 'That match is full' }); return; }
        let slot = 1; while (L.members.some(x => x.slot === slot)) slot++;
        const counts = TEAMS.map(tm => L.members.filter(x => x.team === tm).length);
        mem = { id: m.id, slot, char: charOf(m.char).id, rt: +m.rt || 0, name: String(m.name || 'Guest').slice(0, 20), team: TEAMS[counts.indexOf(Math.min(...counts))], seen: performance.now() };
        L.members.push(mem);
    }
    Online.t.send({ t: 'welcome', name: Online.name, mode: 'lobby', to: m.id, slot: mem.slot });
    lobbyPush();
}
function dropMember(mem) {
    const L = Online.lobby;
    L.members = L.members.filter(x => x !== mem);
    if (L.started) removeFighter(mem.slot);
    lobbyPush();
}
function lobbyTick() {
    if (Online.role !== 'host') return;
    const now = performance.now();
    for (const mem of Online.lobby.members.slice()) if (mem.id !== 'host' && now - mem.seen > 9000) dropMember(mem);
    Online.t.send(publicLobby());
}
export function setLobbySetting(k, v, force = false) {
    if (Online.role !== 'host' || Online.lobby.started || (Online.lobby.locked && !force)) return;
    if (k === 'duel') { v = !!v; if (v && Online.lobby.members.length > 2) { Online.note = '1v1 is only possible with 2 players or fewer'; Online.onChange(); return; } }
    if (k === 'mode' && v === 'sudden') {
        Online.lobby.settings.mode = 'sudden';
        Online.lobby.settings.stocks = 1;
        Online.lobby.settings.startDamage = 200;
        lobbyPush();
        return;
    }
    if (k === 'startDamage') v = Math.max(0, Math.min(249, Math.round(+v) || 0));
    if (Online.lobby.settings.mode === 'sudden' && k === 'startDamage') v = 200;
    if (Online.lobby.settings.mode === 'sudden' && k === 'stocks') v = 1;
    if (k === 'timeLimit') v = Math.max(1, Math.min(10, Math.round(+v) || 5));
    if (k === 'items') v = cleanItems(v);
    if (k === 'map') v = cleanMap(v);
    if (k === 'hazards' || k === 'instantBlow' || k === 'chaos' || k === 'noGrap' || k === 'noWalls') v = !!v;
    if (JSON.stringify(Online.lobby.settings[k]) === JSON.stringify(v)) return;       // no change: don't rebuild the panel under the user's mouse
    Online.lobby.settings[k] = v; lobbyPush();
}
export function setMemberChar(slot, char) {
    if (Online.role !== 'host' || Online.lobby.started) return;
    const mem = Online.lobby.members.find(x => x.slot === slot);
    if (mem && mem.char !== charOf(char).id) { mem.char = charOf(char).id; lobbyPush(); }
}
export function setMemberTeam(slot, team) {
    if (Online.role === 'host') { const mem = Online.lobby.members.find(x => x.slot === slot); if (mem && TEAMS.includes(team)) { mem.team = team; lobbyPush(); } }
    else if (Online.role === 'guest' && slot === Online.slot && Online.t) Online.t.send({ t: 'team', id: Online.myId, team });
}
export function addBot(level, force = false) {
    if (Online.role !== 'host' || Online.mode !== 'lobby' || Online.lobby.started) return false;
    const L = Online.lobby;
    if ((L.locked && !force) || (L.settings.duel && L.members.length >= 2)) return false;
    if (L.members.length >= MAX_PLAYERS || !['static', 'frozen', 'easy', 'medium', 'hard', 'expert', 'master', 'apex'].includes(level)) return false;
    let slot = 1; while (L.members.some(x => x.slot === slot)) slot++;
    const counts = TEAMS.map(tm => L.members.filter(x => x.team === tm).length);
    const label = { static: 'Static Bot', frozen: 'Frozen Bot', easy: 'Easy Bot', medium: 'Medium Bot', hard: 'Hard Bot', expert: 'Expert Bot', master: 'Master Bot', apex: 'Apex Bot' }[level];
    const same = L.members.filter(x => x.bot === level).length;
    const name = same === 0 ? label : `${label} ${same + 1}`;
    if (same === 1) {
        const first = L.members.find(x => x.bot === level);
        if (first && first.name === label) first.name = label + ' 1';
    }
    L.members.push({ id: 'bot' + slot + '_' + Math.random().toString(36).slice(2, 5), slot, char: getMyChar(), name, team: TEAMS[counts.indexOf(Math.min(...counts))], bot: level, seen: Infinity });
    lobbyPush();
    return true;
}
export function kickMember(slot) {
    if (Online.role !== 'host' || Online.lobby.locked) return;
    const mem = Online.lobby.members.find(x => x.slot === slot); if (!mem || mem.id === 'host') return;
    if (!mem.bot) Online.t.send({ t: 'kick', to: mem.id });
    dropMember(mem);
}
export function beginLobbyMatch() {
    if (Online.role !== 'host' || Online.mode !== 'lobby') return false;
    const L = Online.lobby;
    if (L.members.length < 2) { Online.note = 'You need at least 2 players'; Online.onChange(); return false; }
    L.started = true;
    const raceMode = L.settings.mode === 'race', raceChar = raceMode ? CHAR_IDS[Math.floor(Math.random() * CHAR_IDS.length)] : null;
    const cfg = { noGrap: !!L.settings.noGrap && !raceMode, noWalls: !!L.settings.noWalls && !raceMode, chaos: !!L.settings.chaos && !raceMode, instantBlow: !!L.settings.instantBlow && !raceMode, players: L.members.map(x => ({ slot: x.slot, name: x.name, team: x.team, bot: x.bot || null, char: raceChar || x.char || 'luminent' })), teams: L.settings.teams, startDamage: L.settings.mode === 'sudden' ? 200 : Math.min(249, +L.settings.startDamage || 0), stocks: L.settings.mode === 'sudden' ? 1 : (+L.settings.stocks || 3), mode: raceMode ? 'race' : L.settings.mode === 'koth' ? 'koth' : L.settings.mode === 'timer' ? 'timer' : L.settings.mode === 'sudden' ? 'sudden' : 'stock', timeLimit: +L.settings.timeLimit || 5, map: resolveMap(L.settings.map), hazards: raceMode || !!L.settings.hazards, race: raceMode, items: cleanItems(L.settings.items) };
    S.online = 'host'; S.opponentName = null; Online.cfg = cfg;
    { const others = L.members.filter(x => x.slot !== 0 && !x.bot && x.rt > 0); Online.oppRating = others.length ? Math.round(others.reduce((a, x) => a + x.rt, 0) / others.length) : 0; }
    if (!L.members.some(x => x.slot !== 0 && !x.bot)) { Online.rankedQ = false; Online.oppRating = 0; }      // only bots to play against: not a rated match
    NETHOOK.send = (snap) => Online.t && Online.t.send({ t: 'snap', s: snap });
    Online.t.send({ t: 'start', cfg, rts: L.members.filter(x => !x.bot).map(x => ({ slot: x.slot, rt: x.rt || 0 })) });
    startMatchSequence('lobby', { ...cfg, mySlot: 0 });
    Online.onChange();
    return true;
}

export function beginMatch() {
    if (Online.role !== 'host') return;
    S.online = 'host'; S.opponentName = Online.peerName;
    NETHOOK.send = (snap) => Online.t && Online.t.send({ t: 'snap', s: snap });
    Online.t.send({ t: 'start', name: Online.name });
    startMatchSequence('online');
}

/** ---- guest ---- */
export async function joinRoom(code) {
    leaveRoom(false);
    Online.name = displayName(); Online.viaQueue = false; Online.rankedQ = false;
    code = (code || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { set('closed', 'Codes are 4 letters'); return false; }
    Online.role = 'guest'; Online.code = code;
    set('joining', 'Connecting…');
    const my = ++connGen; let tt;
    try { tt = await openTransport(code); } catch (e) { if (my === connGen) { Online.role = null; set('closed', e.message); } return false; }
    if (my !== connGen) { try { tt.close(); } catch (e) { /* stale */ } return false; }
    Online.t = tt;
    const t = Online.t;
    if (t.enableRtc) t.enableRtc('guest');
    NETHOOK.rtt = () => (Online.t && Online.t.info && Online.t.info.rtt) || 0;
    const myId = Online.myId = Math.random().toString(36).slice(2, 8);
    let welcomed = false;
    t.onmessage = (m) => {
        Online.lastRecv = performance.now();
        switch (m.t) {
            case 'welcome': if (m.to && m.to !== myId) break; Online.mode = m.mode === 'lobby' ? 'lobby' : 'pvp'; Online.slot = m.slot || 1; if (Online.mode === 'pvp') Online.oppRating = +m.rt || 0; welcomed = true; Online.peerName = (m.name || 'Host').slice(0, 20); set('connected', 'Connected to ' + Online.peerName); break;
            case 'full': if (m.to === myId) { leaveRoom(false); set('closed', m.why || 'That room is full'); } break;
            case 'kick': if (m.to === myId) { const cb = Online.onLeft; leaveRoom(false); set('closed', 'You were removed from the lobby'); cb('You were removed from the lobby'); } break;
            case 'lobby': if (welcomed) { Online.lobby = { members: m.members, settings: m.settings, started: m.started, locked: !!m.locked }; Online.onChange(); } break;
            case 'start': if (m.to && m.to !== myId) break;
                if (m.train) { Online.inTrain = true; Online.peerName = (m.name || Online.peerName).slice(0, 20); S.online = 'guest'; S.opponentName = Online.peerName; resetSnapshotState(); startMatchSequence('online'); setArena(m.train.arena || 'normal', m.train.theme || 'frontier'); S.hazards = !!m.train.hz; Online.onChange(); break; }
                if (m.cfg) { S.online = 'guest'; Online.lobby.started = true; { const o = (m.rts || []).filter(x => x.slot !== Online.slot && x.rt > 0); Online.oppRating = o.length ? Math.round(o.reduce((a, x) => a + x.rt, 0) / o.length) : 0; } resetSnapshotState(); startMatchSequence('lobby', { ...m.cfg, mySlot: Online.slot }); Online.onChange(); break; }
                Online.peerName = (m.name || Online.peerName).slice(0, 20); S.online = 'guest'; S.opponentName = Online.peerName; resetSnapshotState(); startMatchSequence('online'); break;
            case 'snap': if (S.online === 'guest') applySnapshot(m.s); break;
            case 'leave': { const cb = Online.onLeft; leaveRoom(false); set('closed', 'The host left'); cb('The host left'); break; }
            case 'chat': onRemoteChat(m); break;
            case 'pong': if (m.to === myId && m.ts) { const r = performance.now() - m.ts; Online.rtt = Online.rtt ? Online.rtt * 0.7 + r * 0.3 : r; } break;
        }
    };
    bindChat((msg) => t.send(msg)); clearChat();
    watch();
    const hello = () => t.send({ t: 'hello', id: myId, name: Online.name, char: getMyChar(), rt: myRt() });
    hello();
    const retry = setInterval(() => { if (welcomed || Online.role !== 'guest') clearInterval(retry); else hello(); }, 500);
    setTimeout(() => { if (!welcomed && Online.role === 'guest') { clearInterval(retry); leaveRoom(false); set('closed', 'No room with that code' + (t.local ? ' (this page cannot reach the internet: open the standalone link, see the lobby note)' : '')); } }, 15000);
    pingTimer = setInterval(() => Online.t && Online.t.send({ t: 'ping', id: myId, ts: performance.now(), r: Online.rtt }), 2000);
    return true;
}

/** ---- guest input forwarding (main.js calls these instead of acting locally) ---- */
export function sendAct(a, extra = {}) { if (Online.role === 'guest' && Online.t) Online.t.send({ t: 'act', id: Online.myId, a, ...extra }); }
export function sendHeld(aim) {
    if (Online.role !== 'guest' || !Online.t) return;
    const h = { left: isDown('left'), right: isDown('right'), shield: isDown('shield'), drop: isDown('drop'), up: isDown('up'), jump: isDown('jump') };
    const key = JSON.stringify(h);
    if (key === lastHeld && !aim) return;
    lastHeld = key;
    Online.t.send({ t: 'held', id: Online.myId, ...h, ...(aim || {}) });
}
export function requestRematch() { if (Online.role === 'guest' && Online.t) Online.t.send({ t: 'rematch' }); else if (Online.role === 'host') { if (Online.mode === 'lobby') beginLobbyMatch(); else beginMatch(); } }
export { hasRealtime };


// ---- connection badge: "Direct" = peer to peer (fast), "Relay" = through the public broker (slower)
let badge = null;
setInterval(() => {
    const on = Online.role && Online.t && Online.status === 'connected' && S.gameState !== 'start';
    if (!on) { if (badge) badge.style.display = 'none'; return; }
    if (!badge) {
        badge = document.createElement('div');
        badge.style.cssText = 'position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:14;pointer-events:none;font:800 11px system-ui,sans-serif;letter-spacing:.06em;padding:3px 10px;border-radius:10px;background:rgba(8,12,24,.75);border:1px solid rgba(148,163,184,.3)';
        document.body.appendChild(badge);
    }
    const i = Online.t.info || { mode: 'relay', rtt: 0 };
    const p2p = i.mode === 'p2p', local = i.mode === 'local';
    badge.style.display = 'block';
    badge.style.color = local ? '#a78bfa' : p2p ? '#4ade80' : '#fbbf24';
    badge.textContent = '● ' + (local ? 'SAME BROWSER' : p2p ? 'DIRECT' : 'RELAY') + (i.rtt ? ' · ' + i.rtt + ' ms' : '');
}, 1000);


// ---- party: watch a friend's match. A spectator only listens (their own inputs are never sent) and sees through the friend's fighter.
export async function spectateRoom(code, slot = 0) {
    leaveRoom(false);
    Online.name = displayName(); Online.viaQueue = false; Online.rankedQ = false;
    code = (code || '').trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { set('closed', 'Codes are 4 letters'); return false; }
    Online.role = 'spectator'; Online.code = code;
    set('joining', 'Connecting…');
    try { Online.t = await openTransport(code); } catch (e) { Online.role = null; set('closed', e.message); return false; }
    const t = Online.t, myId = Online.myId = Math.random().toString(36).slice(2, 8);
    let started = false;
    t.onmessage = (m) => {
        Online.lastRecv = performance.now();
        if (m.t === 'start' && m.to === myId && !started) {
            started = true; S.online = 'guest'; S.spectating = true; resetSnapshotState();
            if (m.cfg) { Online.lobby.started = true; startMatchSequence('lobby', { ...m.cfg, mySlot: slot }); }
            else { S.opponentName = m.gn || 'Opponent'; startMatchSequence('online'); S.mySlot = slot === 0 ? 1 : 0; S.opponentName = m.gn; }
            set('connected', 'Watching ' + (m.hn || 'the match'));
        } else if (m.t === 'snap' && started && S.online === 'guest') applySnapshot(m.s);
        else if (m.t === 'leave' && started) { const cb = Online.onLeft; leaveRoom(false); set('closed', 'The match ended'); cb('The match ended'); }
        else if (m.t === 'chat') onRemoteChat(m);
    };
    watch();
    const ask = () => t.send({ t: 'spectate', id: myId, name: Online.name });
    ask();
    const retry = setInterval(() => { if (started || Online.role !== 'spectator') clearInterval(retry); else ask(); }, 600);
    setTimeout(() => { if (!started && Online.role === 'spectator') { clearInterval(retry); leaveRoom(false); set('closed', 'That match is not running anymore'); } }, 10000);
    return true;
}

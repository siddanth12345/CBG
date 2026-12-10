// BUILD_STAMP 20261103ad
// Entry point: input, UI wiring and the fixed-timestep loop. Behaviour of every control is
// carried over 1:1 from the original single-file game.
import { perf, perfFrame, initPerf } from './perfHud.js';
import { CHAR_IDS } from './characters.js';
import { initPresent, showRoulette } from './presentUI.js';
import { initProgress } from './progress.js';
import { displayName } from './account.js';
import { MAP_IDS, cancelMatchTimers } from './gameCore.js';
import { tickRace, initRace } from './raceUI.js';
import { tickChaos } from './chaosUI.js';
import { tickAnnouncer } from './announcer.js';
import { initChatUI } from './chatUI.js';
import {
    S, audio, step, p1, p2, fighters, keys, mouse, dramaticZoom,
    updateAimMatrix, renderHUD, startMatchSequence, gameOverModal, bufferInput, inputBuf, startReplay, tickReplay,
} from './gameCore.js';
import { MetaUI } from './metaUI.js';
import { initKills, tickKills } from './killsUI.js';
import { tierOf, getMeta, botFor, BOT_NAMES } from './meta.js';
import { held, actionsFor, getNfToggle, toggleNeutral, neutralLatched } from './controls.js';
import { TouchControls } from './touch.js';
import { LayoutEditor } from './layoutUI.js';
import { UI } from './ui.js';
import { TrainUI } from './trainUI.js';
import { View } from './render/view.js';
import { Online, leaveRoom, sendAct, sendHeld, requestRematch, joinRoom, hostRoom } from './net/online.js';
import { CustomUI } from './net/customUI.js';
import { CharUI } from './charUI.js';
import { PartyUI } from './net/partyUI.js';
import { Party, joinParty, leaveParty } from './net/party.js';
import { LobbyUI } from './net/lobbyUI.js';
import { joinQueue } from './net/queue.js';
import { ACC, initAccount, setProfileListener, recordResult } from './account.js';
import { AccountUI, Toasts } from './accountUI.js';
import { BorgsUI } from './borgsUI.js';
import { Inbox, startInbox, announceSplinter, acceptInvite, acceptRequest, declineRequest, sendBorgRequest } from './net/inbox.js';
import { isBorg, isSelf, getRequests, onBorgs } from './friends.js';
import { touchMode } from './layout.js';
import { initStory } from './story/ui.js';
import { initFinisher } from './finisher.js';

const $ = (id) => document.getElementById(id);
const view = new View($('gameCanvas')); window.__cbgView = view;
const ui = new UI({ $, closeMenu: () => $('menuDropdown').classList.add('hidden') });
const touch = new TouchControls({
    root: $('luminary-root'), doAction: (a) => doAction(a), releaseAction: (a) => releaseAction(a),
    cancelF: () => { p1.cancelF(); if (S.online === 'guest') sendAct('cancelF'); },
    heldChanged: () => { if (S.online === 'guest') sendHeld(); },
});
ui.layoutEditor = new LayoutEditor({ root: document.body });
const lobby = new LobbyUI({ root: $('luminary-root'), openBtn: $('onlineBtnStart') });
const toasts = new Toasts($('luminary-root'));
const borgsUI = new BorgsUI({ root: $('luminary-root'), toasts, onInviteSent: () => lobby.open('Invite sent. Waiting for your friend to join…') });
const metaUI = new MetaUI({
    root: $('luminary-root'), shopBtn: $('shopBtnStart'), dailyBtn: $('dailyBtnStart'),
    onRanked: () => { audio.init(); const b = botFor(getMeta().rating); S.ranked = true; S.freeBot = false; S.rankBot = b.bot; S.rankMod = b.mod; startMatchSequence(['easy', 'medium', 'hard'].includes(b.bot) ? b.bot : 'hard'); },
    onRankedOnline: () => { audio.init(); S.ranked = false; leaveRoom(false); backToMenu(); lobby.open(); joinQueue(true); },
});
const charUI = new CharUI({
    root: $('luminary-root'), openBtn: $('charBtnStart'), onSort: (id) => metaUI.openSort(id),
    onTry: () => {
        $('menuDropdown').classList.add('hidden');
        $('startScreen').classList.add('hidden');
        ui.closeAll();
        ui.guide.start(10);   // step 11/16: that character's neutral special
    },
});
const custom = new CustomUI({ root: $('luminary-root'), openBtn: $('customBtnStart'), openBorgs: () => borgsUI.open('borgs') });
const trainUI = new TrainUI({ root: $('luminary-root'), isGuideActive: () => ui.guide && ui.guide.active });
const partyUI = new PartyUI({ root: $('luminary-root'), openBtn: $('partyBtnStart'), toasts });
// party: tell the others what I am doing; training with a party opens a room they can join; watching/joining a friend works from the Party panel
Party.myAct = () => {
    if (Online.role === 'spectator') return { k: 'spec' };
    if (Online.role && S.gameState !== 'start') {
        if (Online.mode === 'train' || Online.inTrain) return { k: 'training', code: Online.code, h: Online.role === 'host' };
        if (Online.status === 'connected') return { k: 'match', code: Online.code, slot: Online.slot, kind: Online.mode === 'lobby' ? 'Custom match' : '1v1' };
    }
    if (S.gameState === 'start') return { k: 'menu' };
    if (ui.guide.active) return { k: 'tutorial' };
    return S.gameMode === 'training' ? { k: 'training', code: '', h: false } : { k: 'solo' };
};
setInterval(() => {
    const training = S.gameMode === 'training' && S.gameState !== 'start' && !S.online && !Online.role;
    if (Party.role && training && !ui.guide.active) hostRoom(undefined, 'train');          // others in the party can now join my training
    else if (Online.role === 'host' && Online.mode === 'train' && !Party.role) leaveRoom(true);    // left the party: close the training room
}, 1000);
Inbox.joinParty = (code) => { partyUI.open(); return joinParty(code); };
Party.onGo = (m) => { if (Online.role) return; toasts.show({ text: m.kind === 'lobby' ? 'Your party is starting a custom match' : 'Your party is starting a 1v1', ttl: 4000 }); joinRoom(m.code); };
const accountUI = new AccountUI({ root: $('luminary-root'), startScreen: $('startScreen'), openBorgs: () => borgsUI.open('borgs'), onChange: () => ui.refreshLabels() });

// ---- accounts / inbox
Inbox.onRequest = (from) => toasts.show({ text: `${from} sent you a borg request`, ttl: 12000, actions: [
    { label: 'Accept', fn: () => acceptRequest({ id: (getReq(from) || {}).id, from }) }, { label: 'Later', ghost: true, fn: () => borgsUI.open('reqs') }] });
function getReq(from) { return (JSON.parse(localStorage.getItem('luminary-breq-' + (ACC.status === 'user' ? ACC.userId : 'guest')) || '{}').incoming || []).find(r => r.from === from); }
Inbox.onInvite = (inv) => toasts.show({ text: `${inv.from} invited you to ${inv.kind === 'party' ? 'a party' : inv.kind === 'lobby' ? 'a custom match' : 'a 1v1'}`, ttl: 20000, actions: [
    { label: 'Join', fn: () => { if (inv.kind === '1v1') lobby.open('Joining…'); else if (inv.kind === 'lobby') custom.open(); acceptInvite(inv); } }, { label: 'Decline', ghost: true }] });
setProfileListener(() => { startInbox(); ui.refreshLabels(); });
initAccount().then(() => { if (ACC.status === 'signedOut') accountUI.open('login'); startInbox(); });
window.addEventListener('pagehide', () => { announceSplinter(); });

// ------------------------------------------------------------------ input
// Every gameplay control goes through src/controls.js, so each one can be rebound in the
// Controls menu (start screen and pause menu).
const inMenu = (e) => !!(e.target && e.target.closest && e.target.closest('button, a, input, select, .lm-modal, #menuDropdown'));

let wantFs = false;                 // the player turned fullscreen on: if Safari drops it by itself, re-enter on the next touch
const inFs = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
function enterFs() {
    try {
        const el = document.documentElement;
        const fn = el.requestFullscreen || el.webkitRequestFullscreen;
        if (!fn) return;
        const p = fn.call(el, { navigationUI: 'hide' });
        if (p && p.catch) p.catch(() => {});
    } catch (e) { /* fullscreen not allowed here (some embeds block it) */ }
}
function toggleFullscreen() {
    try {
        if (inFs()) { wantFs = false; (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
        wantFs = true; enterFs();
    } catch (e) { /* ignore */ }
}
document.addEventListener('cbg-fs', toggleFullscreen);
document.addEventListener('cbg-fs-set', (e) => { try { if (e.detail) { if (!inFs()) { wantFs = true; enterFs(); } } else if (inFs()) { wantFs = false; (document.exitFullscreen || document.webkitExitFullscreen).call(document); } } catch (err) { /* ignore */ } });
if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) document.body.classList.add('no-fs');   // iPhone Safari has no fullscreen for pages: hide the button (add the page to the home screen instead)
// No zooming on phones: lock the viewport, block pinch / double-tap zoom / ctrl-wheel zoom.
(() => {
    let v = document.querySelector('meta[name=viewport]');
    if (!v) { v = document.createElement('meta'); v.name = 'viewport'; document.head.appendChild(v); }
    v.content = 'width=device-width,initial-scale=1,maximum-scale=1,minimum-scale=1,user-scalable=no,viewport-fit=cover';
    document.documentElement.style.touchAction = 'pan-x pan-y'; document.body.style.touchAction = document.body.style.touchAction || 'pan-x pan-y';   // pan, never pinch / double-tap zoom
    const onHud = (e) => !!(e.target && e.target.closest && e.target.closest('.tz-hud, .tz-matrix, .tz-b, .tz-zone'));      // two thumbs on the game controls (stick + buttons) must never be treated as a pinch: that cancelled the F button's pointer and killed every side special
    document.addEventListener('touchstart', (e) => { if (e.touches.length > 1 && !onHud(e)) e.preventDefault(); }, { passive: false });
    document.addEventListener('touchmove', (e) => { if ((e.touches.length > 1 || (e.scale && e.scale !== 1)) && !onHud(e)) e.preventDefault(); }, { passive: false });
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
    window.addEventListener('wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
})();
// Safari leaves fullscreen on some swipes (e.g. sliding a button upward). Tell it we did not mean that:
// touch gestures on the game never scroll / pinch / pull, and if it still drops out we re-enter on the next tap.
document.addEventListener('fullscreenchange', () => { if (!inFs() && wantFs && S.gameState !== 'start') wantFs = true; });
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
document.addEventListener('touchmove', (e) => {
    if (e.target && e.target.closest && e.target.closest('.lm-modal, #startScreen, #menuDropdown, .le-screen, input, textarea')) return;   // menus may scroll
    e.preventDefault();
}, { passive: false });
document.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && wantFs && !inFs()) enterFs(); }, true);

function doAction(action) {
    if (action === 'neutral') { if (getNfToggle()) { toggleNeutral(); updateAimMatrix(); } return; }     // "toggle neutral force" setting: press once to force neutral, again to release
    if (action === 'settings') { if (!touchMode()) { if (ui.guide.active) ui.guide.markSettingsOpened(); ui.openSettings(); } return; }
    if (action === 'tutorial') { if (!touchMode()) { if (ui.guide.active) ui.toggleTutorial(); else ui.openTutorial(); } return; }   // PC controls only
    if (action === 'fullscreen') { toggleFullscreen(); return; }
    if (S.gameState !== 'playing') return;
    if (S.online === 'guest') {                                    // the host runs the match: forward the input
        const aim = { wx: mouse.worldX, wy: mouse.worldY, dir: mouse.direction };
        if (action === 'attack') aim.hold = true;
        if (['jump', 'attack', 'grab', 'roll', 'special'].includes(action)) sendAct(action, aim);
        return;
    }
    switch (action) {
        case 'jump': if (!p1.jump()) bufferInput('jump'); break;
        case 'attack': if (!p1.attack(mouse.direction, true)) bufferInput('attack', { dir: mouse.direction, hold: true }); break;
        case 'grab': if (!p1.executeGrabDash(mouse.worldX, mouse.worldY)) bufferInput('grab', { wx: mouse.worldX, wy: mouse.worldY }); break;
        case 'roll': p1.executeRoll(); break;                       // only works while shielding
        case 'special': p1.fPress(mouse.direction); break;          // hold = CBG Core, tap = variant for the aim
    }
}
function releaseAction(action) {
    if (action === 'attack') { inputBuf.hold = false; if (S.online === 'guest') sendAct('attackUp'); else p1.releaseAttack(); return; }
    if (S.online === 'guest') {
        if (action === 'special' && S.gameState === 'playing') sendAct('specialUp', { wx: mouse.worldX, wy: mouse.worldY, dir: mouse.direction, force: !!mouse.forceDir });
        return;
    }
    if (action === 'special') {
        if (S.gameState === 'playing') p1.fRelease(mouse.direction, mouse.worldX, mouse.worldY, !!mouse.forceDir);
        else p1.cancelF();
    }
}

// ---- in-game menu: Esc toggles it instantly; it lists the players in the match with an add-borg button
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function renderMenuPlayers() {
    const box = $('menuPlayers'); if (!box) return;
    const list = fighters.filter(f => f.active);
    if (S.gameState === 'start' || !list.length) { box.innerHTML = ''; return; }
    const outgoing = getRequests().outgoing.map(r => String(r.to).toLowerCase());
    const humans = list.filter(f => !f.isAI).length;
    const rows = list.map(f => {
        const bot = f.isAI;
        const me = S.match ? f.slot === (S.mySlot || 0) : f === p1;
        const nm = esc(f.name);
        let btn = '';
        if (!bot && !me) {
            if (isBorg(f.name)) btn = '<span class="lm-mp-tag">borg</span>';
            else if (outgoing.includes(String(f.name).toLowerCase())) btn = '<span class="lm-mp-tag">sent</span>';
            else btn = `<button class="lm-mp-add" data-addborg="${nm}" title="Send a borg request">+ Borg</button>`;
        }
        return `<div class="lm-mp-row"><span class="lm-mp-dot" style="background:${f.color}"></span><span class="lm-mp-name">${nm}${me ? ' (you)' : ''}${bot ? ' · CPU' : ''}</span>${btn}</div>`;
    }).join('');
    box.innerHTML = `<div class="lm-mp-head">Players <b>${list.length}${S.match ? ' / 8' : ''}</b>${list.length !== humans ? ` <i>${humans} human</i>` : ''}</div>${rows}`;
}
$('menuPlayers').addEventListener('click', async (e) => {
    e.stopPropagation();
    const b = e.target.closest('[data-addborg]'); if (!b) return;
    b.disabled = true;
    const r = await sendBorgRequest(b.dataset.addborg);
    toasts.show({ text: r.msg, ttl: 4000 });
    renderMenuPlayers();
});
onBorgs(() => { if (!$('menuDropdown').classList.contains('hidden')) renderMenuPlayers(); });
function toggleGameMenu() {
    const dd = $('menuDropdown');
    if (dd.classList.contains('hidden')) { renderMenuPlayers(); dd.classList.remove('hidden'); } else dd.classList.add('hidden');
}
window.addEventListener('keydown', (e) => {
    if (e.code !== 'Escape' || e.repeat) return;
    if (!['playing', 'countdown'].includes(S.gameState)) return;
    if (document.querySelector('.lm-modal:not(.lm-hidden)') || ui.guide.active) return;   // a dialog / the tutorial owns Esc
    e.preventDefault();
    toggleGameMenu();
});

window.addEventListener('keydown', (e) => {
    audio.init();
    const acts = actionsFor(e.code);
    if (acts.length) { if (e.code === 'Space' || e.code === 'Tab' || e.code.startsWith('Arrow')) e.preventDefault(); }
    if (e.repeat) return;
    held.add(e.code);
    for (const a of acts) doAction(a);
    if (S.online === 'guest') sendHeld();
});
window.addEventListener('keyup', (e) => {
    const was = held.has(e.code);
    held.delete(e.code);
    if (was) for (const a of actionsFor(e.code)) releaseAction(a);
    if (S.online === 'guest') sendHeld();
});
// losing focus while holding a key must not leave a charge (or a direction) stuck
window.addEventListener('blur', () => { p1.cancelF(); p1.releaseAttack(); held.clear(); if (S.online === 'guest') { sendAct('cancelF'); sendHeld(); } });

let lastAimSent = 0;
window.addEventListener('mousemove', (e) => {
    if (mouse.touchMode) return;
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    view.setPointer(e.clientX, e.clientY);   // pointer -> world position on the play plane
    updateAimMatrix();
    if (S.online === 'guest') {              // keep the host's copy of my aim fresh (throws, dashes, Core)
        const now = performance.now();
        if (now - lastAimSent > 50) { lastAimSent = now; sendHeld({ wx: mouse.worldX, wy: mouse.worldY }); }
    }
});

window.addEventListener('wheel', (e) => {
    audio.init();
    const tabs = e.target.closest && e.target.closest('.lm-tabs');
    if (tabs && tabs.scrollWidth > tabs.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { tabs.scrollLeft += e.deltaY; e.preventDefault(); return; }       // wheel over a tab bar scrolls it sideways
    if (e.target.closest && e.target.closest('.lm-modal, .lm-panel, .lm-train-panel, #menuDropdown')) return;      // panels scroll normally, they must not trigger a roll
    if (S.gameState !== 'playing' || mouse.touchMode) return;
    e.preventDefault();
    if (S.online === 'guest') { sendAct('roll'); return; }
    p1.executeRoll();                        // hold shield + scroll
}, { passive: false });

window.addEventListener('contextmenu', (e) => e.preventDefault());

window.addEventListener('mousedown', (e) => {
    audio.init();
    if (inMenu(e) || mouse.touchMode) return;
    const code = 'Mouse' + e.button;
    held.add(code);
    for (const a of actionsFor(code)) doAction(a);
    if (S.online === 'guest') sendHeld();
});
window.addEventListener('mouseup', (e) => {
    if (mouse.touchMode) return;
    const code = 'Mouse' + e.button;
    const was = held.has(code);
    held.delete(code);
    if (was) for (const a of actionsFor(code)) releaseAction(a);
    if (S.online === 'guest') sendHeld();
});

// ------------------------------------------------------------------ menus
const menuDropdown = $('menuDropdown');
$('menuToggleBtn').addEventListener('click', (e) => { e.stopPropagation(); toggleGameMenu(); });
window.addEventListener('click', () => { if (!menuDropdown.classList.contains('hidden')) menuDropdown.classList.add('hidden'); });
$('menuResumeBtn').addEventListener('click', () => menuDropdown.classList.add('hidden'));
$('menuTutorialBtn').addEventListener('click', () => { menuDropdown.classList.add('hidden'); ui.openTutorial(); });
$('menuControlsBtn').addEventListener('click', () => { menuDropdown.classList.add('hidden'); ui.openSettings(); });
$('menuRestartBtn').addEventListener('click', () => { menuDropdown.classList.add('hidden'); if (!S.online) startMatchSequence(S.trainRace ? 'training' : S.gameMode); });

function backToMenu() {
    cancelMatchTimers();
    ui.guide.stop();
    if (S.online || Online.role) leaveRoom();
    for (const id of ['gameHud', 'aimMatrixHud', 'inGameMenuContainer', 'trainMenuBtn']) $(id).classList.add('hidden');
    try { trainUI.close(); } catch (e) { /* ok */ }
    dramaticZoom.active = false;
    S.gameState = 'start';
    $('startScreen').classList.remove('hidden');
    view.showcase.start();
}
$('menuQuitBtn').addEventListener('click', () => { menuDropdown.classList.add('hidden'); backToMenu(); });
$('exitBtn').addEventListener('click', () => { gameOverModal.classList.add('hidden'); S.ranked = false; S.rankBot = null; backToMenu(); });
initKills(); initRace(); initPresent(); initProgress(); initChatUI();
$('rematchBtn').addEventListener('click', () => { if (S.online) requestRematch(); else if (S.trainRace) startMatchSequence('training'); else if (S.matchCfg && S.match) { const c = S.matchCfg; if (c.race) { const pl = c.players, ch = CHAR_IDS[Math.floor(Math.random() * CHAR_IDS.length)]; pl.forEach(p => { p.char = ch; }); document.getElementById('gameOverModal').classList.add('hidden'); showRoulette(ch, () => startMatchSequence('lobby', c)); } else startMatchSequence('lobby', c); } else startMatchSequence(S.gameMode); });      // a rematch replays the same custom match / race (a race gets a new shared character)

const trainMenuBtn = $('trainMenuBtn');
if (trainMenuBtn) trainMenuBtn.addEventListener('click', () => trainUI.open());


for (const [id, mode] of [['easyModeBtn', 'easy'], ['mediumModeBtn', 'medium'], ['hardModeBtn', 'hard'], ['trainingModeBtn', 'training']]) {
    $(id).addEventListener('click', () => { audio.init(); S.ranked = false; S.freeBot = false; S.rankBot = null; startMatchSequence(mode); });
}
{
    const rb = $('raceModeBtn');
    if (rb) rb.addEventListener('click', () => {
        audio.init(); S.ranked = false; S.freeBot = false; S.rankBot = null;
        const ids = CHAR_IDS, ch = ids[Math.floor(Math.random() * ids.length)], map = MAP_IDS[Math.floor(Math.random() * MAP_IDS.length)];
        const me = displayName() || 'You', rb = botFor(getMeta().rating).bot;       // the racers are as good as the bots your rank would face
        showRoulette(ch, () => startMatchSequence('lobby', { mySlot: 0, teams: false, startDamage: 0, stocks: 99, mode: 'race', timeLimit: 5, map, race: true, quick: true, hazards: true, items: { on: false, types: [] },
            players: [{ slot: 0, name: me, team: 'a', char: ch, bot: null }, ...[1, 2, 3].map(i => ({ slot: i, name: BOT_NAMES[rb] ? BOT_NAMES[rb].replace(' Bot', '') + ' ' + i : 'Racer ' + i, team: 'a', char: ch, bot: rb }))] }));
    });
}
for (const [id, bot] of [['expertModeBtn', 'expert'], ['masterModeBtn', 'master'], ['apexModeBtn', 'apex']]) {
    const el = $(id); if (!el) continue;
    el.addEventListener('click', () => { audio.init(); S.ranked = false; S.freeBot = true; S.rankBot = bot; S.rankMod = ['rusher', 'zoner', 'turtle', 'trickster'][Math.floor(Math.random() * 4)]; startMatchSequence('hard'); });
}

// ------------------------------------------------------------------ loop
// The original stepped its simulation once per animation frame (60 Hz displays). A fixed
// 60 Hz accumulator keeps the exact same feel on any refresh rate; rendering interpolates.
const STEP = 1 / 60;
let acc = 0;
let last = performance.now();

let resultRecorded = false;
function onlineGameOver() {
    if (S.online && S.gameState === 'gameover' && S.winnerRole) {
        if (!resultRecorded) { resultRecorded = true; recordResult(S.winnerRole === 'lobby' ? !!S.iWon : S.winnerRole === S.online); $('requeueBtn').classList.toggle('hidden', !Online.viaQueue || Online.mode === 'lobby'); }
    } else if (S.gameState !== 'gameover') resultRecorded = false;
}
$('requeueBtn').addEventListener('click', () => { $('gameOverModal').classList.add('hidden'); leaveRoom(); backToMenu(); lobby.open(); joinQueue(true, Online.queueKind || '1v1'); });

function frame(now) {
    if (window.__storyOn) { last = now; requestAnimationFrame(frame); return; }         // the story overlay is up: the arena behind it sleeps
    const T0 = performance.now(); tickKills();
    S.rankedQ = !!(Online.viaQueue && Online.rankedQ && S.online); S.viaQueue = !!(Online.viaQueue && S.online); S.oppRating = S.online ? Online.oppRating : 0;
    const dt = Math.min(0.1, (now - last) / 1000), rawDt = Math.min(0.5, (now - last) / 1000);
    last = now;
    try {
        if (S.replay) { if (!window.__luminaryPaused) tickReplay(rawDt * 60); acc = 0; }          // replays follow the clock, not the frame count: smooth and true speed even when the match itself lagged
        else if (!window.__luminaryPaused) {
            acc += dt;
            if (S.kcT > 0 && !S.replay) S.kcT = Math.max(0, S.kcT - dt);
            let n = 0;
            const ts = performance.now(); while (acc >= STEP && n < 2) { step(); acc -= STEP; n++; } perf.sim = performance.now() - ts;
            if (n === 2) acc = 0;   // was 3: catching up 3 physics ticks/frame caused mobile lag spikes
        }
        ui.guide.tick();
        touch.tick();
        onlineGameOver();
        const th = performance.now(); renderHUD(); tickRace(); tickChaos(); tickAnnouncer(); perf.hud = performance.now() - th;
        const tv = performance.now(); view.update(dt, window.__luminaryPaused ? 0 : acc / STEP); perf.view = performance.now() - tv;
    } catch (err) {
        console.error('frame', err);
    }
    perfFrame(rawDt * 1000, view);
    requestAnimationFrame(frame);
}

Online.onLeft = (msg) => { backToMenu(); lobby.open(msg); };
updateAimMatrix();
initPerf();
initStory(); initFinisher();
view.showcase.start();
requestAnimationFrame(frame);

// handy for debugging / automated tests
window.__luminary = { S, p1, p2, view, step, keys, mouse, startMatchSequence, touch, trainUI };

let _lastMusicState = '';
function tickMusic(force) {
    try {
        const key = S.gameState + '|' + (S.arena || '') + '|' + (S.theme || '') + '|' + !!(S.match);
        const want = (S.gameState === 'start' || S.demo) ? 'title'
            : (S.gameState === 'playing' || S.gameState === 'countdown' || !!S.replay)
                ? (S.match
                    ? audio.musicForMap(S.match.map || (S.theme === 'horizon' ? (S.arena === 'lobby' ? 'bighorizon' : 'horizon') : (S.arena === 'lobby' ? 'big' : 'frontier')))
                    : (S.gameMode === 'training' ? 'training'
                        : audio.musicForMap(S.theme === 'horizon' ? (S.arena === 'lobby' ? 'bighorizon' : 'horizon') : (S.arena === 'lobby' ? 'big' : 'frontier'))))
                : null;
        if (!want) return;
        // retry while paused (browser autoplay) or on scene change
        if (!force && key === _lastMusicState && audio._music && !audio._music.paused && audio._musicKey === want) return;
        _lastMusicState = key;
        audio.playMusic(want);
    } catch (e) { /* */ }
}
// browsers keep music silent until the page gets a tap / key press: show a hint on the menu until it is actually playing
let _hint = null;
function musicHint() {
    try {
        const blocked = !!audio._music && audio._music.paused && audio.musicVolume > 0;
        const L_ = document.getElementById('cbgLoader'), loaderDone = !L_ || L_.classList.contains('gone');
        if (blocked && S.gameState === 'start' && loaderDone) {
            if (!_hint) { _hint = document.createElement('div'); _hint.id = 'cbgMusicHint'; _hint.textContent = '\u{1F50A} Tap or press any key for music'; document.body.appendChild(_hint); }
            _hint.style.display = '';
        } else if (_hint) _hint.style.display = 'none';
    } catch (e) { /* */ }
}
let _nfPill = null;
function nfPill() {                                  // PC: a small pill shows while neutral force is latched on
    try {
        const on = getNfToggle() && neutralLatched() && (S.gameState === 'playing' || S.gameState === 'countdown');
        if (on && !_nfPill) { _nfPill = document.createElement('div'); _nfPill.id = 'cbgNfPill'; _nfPill.textContent = 'NEUTRAL FORCE ON'; document.body.appendChild(_nfPill); }
        if (_nfPill) _nfPill.style.display = on ? '' : 'none';
    } catch (e) { /* */ }
}
window.addEventListener('cbg-nf', () => { nfPill(); updateAimMatrix(); });
setInterval(() => { tickMusic(false); musicHint(); nfPill(); }, 500);
const unlockMusic = () => { try { audio.init(); tickMusic(true); } catch (e) {} };
for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchstart', 'touchend', 'mousedown', 'click']) {
    document.addEventListener(ev, unlockMusic, { passive: true, capture: true });
}


// warm up the online relay in the background so hosting / joining connects without a wait (the transports load lazily otherwise)
setTimeout(() => { import('./net/supa.js').then(m => { m.getRealtimeClient().catch(() => {}); }).catch(() => {}); }, 1500);

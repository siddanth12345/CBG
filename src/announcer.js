// Announcer: a voice (the browser's speech synthesis) plus a big caption for the moments of a match: countdown, KOs, last stocks, the clock, tag / hill changes, chaos twists, the winner.
import { S, fighters, audio, CHAOS_EVENTS } from './gameCore.js';
import { debrisWarn } from './raceTracks.js';

const KEY = 'luminary.announcer';
export const announcerOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch (e) { return true; } };
export const setAnnouncer = (on) => { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) { /* ignore */ } if (!on) { try { speechSynthesis.cancel(); } catch (e) { /* ignore */ } } };

let cap = null, capT = 0, voice = null, lastSay = {}, st = {};
function caption(text, big) {
    if (!cap) { cap = document.createElement('div'); cap.style.cssText = 'position:fixed;left:50%;top:21%;transform:translateX(-50%);z-index:44;pointer-events:none;font:900 clamp(22px,4.2vw,46px) system-ui,sans-serif;letter-spacing:.1em;color:#fff;text-shadow:0 0 22px #38bdf8,0 4px 12px #000;white-space:nowrap;opacity:0;transition:opacity .25s'; document.body.appendChild(cap); }
    cap.textContent = text; cap.style.fontSize = big ? 'clamp(30px,6vw,64px)' : ''; cap.style.opacity = 1; clearTimeout(capT); capT = setTimeout(() => { cap.style.opacity = 0; }, big ? 1500 : 1100);
}
const DEEP = /daniel|google uk english male|microsoft (guy|mark|david|ryan|george)|\balex\b|\bfred\b|aaron|arthur|oliver|rishi|gordon|lee\b|james|male/i;
function pickVoice() {
    try {
        const all = speechSynthesis.getVoices(), vs = all.filter(v => /^en/i.test(v.lang));
        voice = vs.find(v => DEEP.test(v.name) && !/female|samantha|karen|moira|tessa|victoria|zira|susan|hazel/i.test(v.name)) || vs.find(v => /^en[-_](gb|au|us)/i.test(v.lang)) || vs[0] || null;
    } catch (e) { voice = null; }
}
let unlocked = false, keep = [], noVoiceWarned = false;
function unlock() {                                                  // phones only let speech start after a tap: speak one near-silent word on the first touch / key / click
    if (unlocked) return; unlocked = true;
    try { speechSynthesis.resume(); const u = new SpeechSynthesisUtterance('.'); u.volume = 0.01; keep.push(u); u.onend = u.onerror = () => { keep = keep.filter(x => x !== u); }; speechSynthesis.speak(u); } catch (e) { /* ignore */ }
}
try { for (const ev of ['pointerdown', 'keydown', 'touchend', 'click']) window.addEventListener(ev, unlock, { once: true, passive: true }); if ('speechSynthesis' in window) { speechSynthesis.onvoiceschanged = pickVoice; pickVoice(); } } catch (e) { /* ignore */ }
/** make a line sound like a fight announcer: pauses after the first word of big lines */
const dramatic = (t, big) => { let x = String(t).toLowerCase().replace(/!/g, '.'); if (big && /\s/.test(x)) x = x.replace(/\s+/, '... '); return x; };
function speakNow(text, o) {
    const u = new SpeechSynthesisUtterance(dramatic(text, o.big)); u.lang = (voice && voice.lang) || 'en-US'; u.rate = o.rate || (o.big ? 0.72 : 0.86); u.pitch = o.pitch || (o.big ? 0.35 : 0.5); u.volume = 1; if (voice) u.voice = voice;
    keep.push(u); const drop = () => { keep = keep.filter(x => x !== u); }; u.onend = drop; u.onerror = drop;      // Chrome drops an utterance that is garbage-collected mid-speech: hold a reference until it ends
    if (keep.length > 6) keep = keep.slice(-6);
    speechSynthesis.resume(); speechSynthesis.speak(u);
}
/** say(text, { key, gap, big, cut }) — key + gap (ms) stop the same line repeating too fast */
export function say(text, o = {}) {
    if (!announcerOn() || ((audio.muted || S.demo) && !o.force)) return;
    const now = performance.now(), k = o.key || text;
    if (lastSay[k] && now - lastSay[k] < (o.gap || 1500)) return; lastSay[k] = now;
    caption(text, o.big);
    try {
        if (!('speechSynthesis' in window)) { if (!noVoiceWarned) { noVoiceWarned = true; caption('(this browser has no announcer voice)'); } return; }
        if (!voice) pickVoice();
        if (o.cut || speechSynthesis.pending) { speechSynthesis.cancel(); setTimeout(() => { try { speakNow(text, o); } catch (e) { /* ignore */ } }, 80); }      // Chrome swallows a speak() that comes right after cancel(): wait a beat
        else speakNow(text, o);
    } catch (e) { /* no voice on this device: the caption still shows */ }
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const nm = (f) => String(f.name || f.tagName || 'Player').slice(0, 14);
let seen = { hit: false, lead: -2, ld: 0, dmg: {}, dth: {}, two: false, cpn: {}, half: false, gs: '', cd: -9, stocks: {}, kills: {}, it: -2, who: -2, chaos: 0, tl: 0, sd: false, first: true, fin: {}, dw: false };
export function tickAnnouncer() {
    if (!S.match && S.gameMode !== 'training') { seen.gs = S.gameState; return; }
    const gs = S.gameState;
    if (gs === 'countdown' || gs === 'playing') {
        if (S.cdN !== seen.cd && S.cdN >= 0) { say(S.cdN === 0 ? 'Go!' : String(S.cdN), { key: 'cd' + S.cdN, gap: 400, big: true, cut: true }); }
        seen.cd = S.cdN;
    }
    if (gs === 'playing' && S.match && !S.demo) {
        if (seen.gs !== 'playing') { seen.first = true; seen.kills = {}; seen.stocks = {}; seen.it = -2; seen.who = -2; seen.chaos = 0; seen.tl = 0; seen.sd = false; seen.fin = {}; seen.dw = false; seen.hit = false; seen.lead = -2; seen.ld = 0; seen.dmg = {}; seen.dth = {}; seen.two = false; seen.cpn = {}; seen.half = false; seen.anyKill = false; }
        const act = fighters.filter(f => f.active);
        for (const f of act) {
            const key = f.slot, ks = f.kills || 0, sk = f.stocks;
            if (!seen.first && ks > (seen.kills[key] || 0)) { const n = ks; say(n === 1 && !seen.anyKill ? `First blood! ${nm(f)} draws it` : n >= 5 ? `${nm(f)} is unstoppable` : n === 3 ? `${nm(f)} is on fire` : pick([`${nm(f)} scores`, `Devastating hit by ${nm(f)}`, `${nm(f)}. Absolutely crushing`, `What a knockout by ${nm(f)}`]), { key: 'k' + key, gap: 2500 }); seen.anyKill = true; }
            if (!seen.first && S.match.mode === 'stock' && sk === 1 && (seen.stocks[key] || 9) > 1) say(`${nm(f)}, final stock`, { key: 'fs' + key, gap: 3000 });
            seen.kills[key] = ks; seen.stocks[key] = sk;
        }
        const byId = (id) => (id && typeof id === 'object') ? id : act.find(x => x.slot === id);
        for (const f of act) {                                       // hits: the very first one, and the big damage milestones
            const dm = f.damage || 0, pv = seen.dmg[f.slot] || 0;
            if (!seen.first && dm > pv + 2 && !seen.hit) { seen.hit = true; const a = byId(f.lastHitBy); say(a && a !== f ? `First hit! ${nm(a)} lands it` : 'First hit!', { key: 'fh', gap: 5000, big: true }); }
            else if (!seen.first && S.match.mode !== 'timer' && ((pv < 100 && dm >= 100) || (pv < 150 && dm >= 150))) say(pick([`${nm(f)} is in danger`, `${nm(f)} is hurting`, `${nm(f)} cannot take much more`]), { key: 'dg' + f.slot, gap: 5000 });
            else if (!seen.first && dm - pv >= 22 && !S.race) say(pick(['Massive hit', 'What a blow', 'That one hurt', 'Brutal']), { key: 'bighit', gap: 3500 });
            seen.dmg[f.slot] = dm;
        }
        if (!S.race && S.match.mode === 'stock' && act.length > 2) { const alive = act.filter(f => !f.out && f.stocks > 0); if (alive.length === 2 && !seen.two) { seen.two = true; say('Down to the final two', { key: 'two', gap: 9000, big: true }); } }
        if (S.sudden && !seen.sd) say('Sudden death!', { big: true, cut: true }); seen.sd = !!S.sudden;
        if (S.match.mode === 'timer' && !S.sudden) {
            const sec = Math.ceil((S.timeLeft || 0) / 60);
            if (sec <= 30 && sec > 29 && seen.tl !== 30) { say('Thirty seconds left', { key: 't30' }); seen.tl = 30; }
            if (sec <= 10 && sec > 9 && seen.tl !== 10) { say('Ten seconds', { key: 't10' }); seen.tl = 10; }
        }
        const M = S.md;
        if (M && M.sub === 'koth' && M.who !== seen.who) { const f = act.find(x => x.slot === M.who); if (f) say(`${nm(f)} takes the hill`, { key: 'hill', gap: 2500 }); else if (seen.who >= 0) say('Hill is open', { key: 'hillopen', gap: 3000 }); seen.who = M.who; }
        if (S.chaos && S.chaos.shown && S.chaos.shown.n !== seen.chaos) { seen.chaos = S.chaos.shown.n; say(CHAOS_EVENTS[S.chaos.shown.ev] || 'Chaos', { key: 'chaos', gap: 500, rate: 1.15 }); }
        if (S.race && S.match.race) {                                  // races: debris warning, first across the line
            const w = debrisWarn(S.race.t, S.race.nextV); if (w && !seen.dw) say(pick(['Debris incoming', 'Incoming debris. Brace yourselves']), { key: 'deb', gap: 4000, big: true }); seen.dw = w;
            { const live = act.filter(f => !f._finT); if (live.length > 1 && S.race.t > 300) {          // the lead changes hands
                const top = live.reduce((a, b) => ((b._rp || b.x) > (a._rp || a.x) ? b : a)), gap = (top._rp || top.x) - Math.max(...live.filter(f => f !== top).map(f => f._rp || f.x));
                if (gap > 160 && top.slot !== seen.lead) { if (seen.lead !== -2) say(`${nm(top)} takes the lead`, { key: 'lead', gap: 6000 }); seen.lead = top.slot; } } }
            for (const f of act) {
                const dt = f.deaths || 0; if (dt > (seen.dth[f.slot] || 0) && !seen.first) say(pick([`${nm(f)} takes a fall`, `${nm(f)} is sent back`, `Ouch. ${nm(f)} falls`]), { key: 'fall' + f.slot, gap: 5000 }); seen.dth[f.slot] = dt;
                const c = f._cp && f._cp.l; if (c && c !== seen.cpn[f.slot]) { if (seen.cpn[f.slot] !== undefined) say(`${nm(f)} hits a checkpoint`, { key: 'cp' + f.slot, gap: 7000 }); seen.cpn[f.slot] = c; } else if (!c && seen.cpn[f.slot] === undefined) seen.cpn[f.slot] = 0;
            }
            if (!seen.half && S.race.finishX && act.some(f => (f._rp || f.x) > (S.race.finishX) * 0.5)) { seen.half = true; say('Halfway there', { key: 'half', gap: 9000 }); }
            for (const f of fighters) if (f._finT && !seen.fin[f.slot]) { seen.fin[f.slot] = 1; say(Object.keys(seen.fin).length === 1 ? `${nm(f)} takes the victory` : `${nm(f)} crosses the line`, { key: 'fin' + f.slot, gap: 800, big: Object.keys(seen.fin).length === 1 }); }
        }
        seen.first = false;
    }
    if (gs === 'gameover' && seen.gs !== 'gameover') say(S.winnerLabel ? (S.winnerLabel + ' wins') : 'Game', { key: 'end', gap: 500, big: true, cut: true, rate: 0.66 });
    seen.gs = gs;
}

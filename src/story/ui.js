// Story wiring: the intro (plays on every launch, always skippable), per-character stories, stage cards, pre-match banter,
// win-screen lines and the rotating lore lines on the menu. Text only: nothing here plays audio.
import { StoryPlayer } from './engine.js';
import { CHAPTERS, PROLOGUE, TIPS, STAGE_LORE, TRACK_LORE, ACCENT, WHO_NAME, startLines, winLines, bondOf, circleBeats } from './lore.js';
import { drillerSVG } from './driller.js';
import { portraitSVG } from '../characters.js';
import { S, fighters } from '../gameCore.js';

let player = null;
const get = () => player || (player = new StoryPlayer());

export function playChapter(id, back) {
    let beats, label = 'Leave this chapter?';
    if (id.startsWith('circle:')) beats = circleBeats(id.slice(7));
    else { const ch = CHAPTERS.find((c) => c.id === id); if (!ch) return; beats = ch.beats(); if (id === 'prologue') label = 'Skip the story?'; }
    get().play(beats, { label, onDone: () => { if (back) back(); } });
}

// ---------------------------------------------------------------- stage card at match start
let cardEl = null, cardTimer = 0, lastCard = 0;
function showCard(kicker, name, line) {
    if (!cardEl) { cardEl = document.createElement('div'); cardEl.id = 'stageCard'; document.body.appendChild(cardEl); }
    clearTimeout(cardTimer); cardEl.className = '';
    const plain = String(line).replace(/\{p\d*\}/g, '');
    cardEl.innerHTML = `<small>${kicker}</small><b>${name}</b><p></p>`;
    const p = cardEl.querySelector('p'); let n = 0; void cardEl.offsetWidth; cardEl.classList.add('on');
    const tick = () => { n += 2; p.textContent = plain.slice(0, n); if (n < plain.length && cardEl.classList.contains('on')) cardTimer = setTimeout(tick, 22); else cardTimer = setTimeout(() => cardEl.classList.remove('on'), 3400); };
    cardTimer = setTimeout(tick, 350);
}

// ---------------------------------------------------------------- banter: a small, non-blocking text box
let bn = null, bnRun = 0;
const plainText = (t) => String(t).replace(/\{p\d*\}/g, '').replace(/\{\/?shake\}/g, '').replace(/\*/g, '');
function banter(lines, delay = 0) {
    if (!lines || !lines.length) return;
    if (!bn) { bn = document.createElement('div'); bn.id = 'banter'; bn.innerHTML = '<div class="bn-face"></div><div class="bn-body"><b></b><p></p></div>'; document.body.appendChild(bn); }
    const run = ++bnRun, face = bn.querySelector('.bn-face'), nm = bn.querySelector('b'), tx = bn.querySelector('p');
    let i = 0;
    const alive = () => run === bnRun && !window.__storyOn;
    const hide = () => { if (run === bnRun) bn.classList.remove('on'); };
    const next = () => {
        if (!alive()) return hide(); if (i >= lines.length) return setTimeout(hide, 600);
        const L = lines[i++], who = L.who, col = ACCENT[who] || '#7dd3fc', text = plainText(L.t);
        face.innerHTML = who === 'driller' ? drillerSVG() : portraitSVG(who, col); face.style.borderColor = col; nm.textContent = (WHO_NAME[who] || who).toUpperCase(); nm.style.color = col; tx.textContent = ''; bn.classList.add('on');
        let n = 0; const tick = () => { if (!alive()) return hide(); n++; tx.textContent = text.slice(0, n); if (n < text.length) setTimeout(tick, 32); else setTimeout(next, 1250); }; tick();
    };
    setTimeout(() => { if (run === bnRun) next(); }, delay);
}
const active = () => fighters.filter((f) => f && f.active && f.char);
function startBanter() {
    if (S.race && S.race.name) return;
    const fs = active(); if (fs.length < 2) return;
    const me = fs.find((f) => f.slot === (S.mySlot || 0)) || fs[0];
    // prefer a pair that has a real bond, starting with the person playing
    const others = fs.filter((f) => f !== me && f.char !== me.char);
    let a = me, b = others.find((f) => bondOf(me.char, f.char)) || null;
    if (!b) { for (const x of fs) for (const y of fs) if (!b && x !== y && x.char !== y.char && bondOf(x.char, y.char)) { a = x; b = y; } }
    if (!b) b = others[0] || fs.find((f) => f !== me);
    if (!b) return;
    banter(startLines(a.char, b.char));
}
function onCountdown() {
    const now = performance.now(); if (now - lastCard < 2500 || window.__storyOn || S.demo) return; lastCard = now;
    if (S.race && S.race.name) showCard('RACE', S.race.name, TRACK_LORE[S.race.name] || '');
    else { const l = STAGE_LORE[S.theme] || STAGE_LORE.frontier; showCard('STAGE', l.name, l.line); if (S.gameMode !== 'training') setTimeout(() => { if (S.gameState === 'playing') startBanter(); }, 4300); }
}

// the win screen: the victory pose is on screen, the winner says something and the loser answers
let lastVic = 0;
function watchVictory() {
    const v = S.vic; if (!v || v.t0 === lastVic) return; lastVic = v.t0;
    const ws = S.winnerSlots || [], win = fighters.filter((f) => f && f.active && f.char && ws.includes(f.slot)), lose = fighters.filter((f) => f && f.active && f.char && !ws.includes(f.slot));
    if (!win.length) return;
    const w = win.find((f) => f.slot === (S.mySlot || 0)) || win[0], l = lose.find((f) => bondOf(w.char, f.char)) || lose[0];
    if (w.char === 'ember') return;                                  // Ember's win has no spoken line: only the "Darn it." caption
    banter(l ? winLines(w.char, l.char) : [{ who: w.char, t: winLines(w.char, w.char)[0].t }], 900);
}

// ---------------------------------------------------------------- init
export function initStory() {
    window.__cbgStory = { intro: (cb) => get().play(PROLOGUE, { label: 'Skip the story?', onDone: () => cb() }) };
    const cs = document.getElementById('countdownScreen');
    if (cs) new MutationObserver(() => { if (!cs.classList.contains('hidden')) onCountdown(); }).observe(cs, { attributes: true, attributeFilter: ['class'] });
    setInterval(watchVictory, 300);
    // rotating lore lines under the title
    const tip = document.getElementById('cbgTip'), start = document.getElementById('startScreen');
    if (tip) { let last = -1; const roll = () => { if (start && start.classList.contains('hidden')) return; let i; do { i = (Math.random() * TIPS.length) | 0; } while (i === last && TIPS.length > 1); last = i; tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[i]; tip.classList.add('on'); }, 450); }; roll(); setInterval(roll, 11000); }
    window.__cbgStoryPlayer = get; window.__cbgBanter = banter;        // for tests
}

// Story wiring: the first-launch intro, the Story chapter menu, stage cards at match start, and the rotating lore lines on the menu.
import { StoryPlayer } from './engine.js';
import { CHAPTERS, PROLOGUE, TIPS, STAGE_LORE, TRACK_LORE, ACCENT } from './lore.js';
import { S } from '../gameCore.js';

const KEY = 'luminary/storySeen';
let player = null;
const get = () => player || (player = new StoryPlayer());
export const storySeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } };
const mark = () => { try { localStorage.setItem(KEY, '1'); } catch (e) { /* storage blocked */ } };

export function playChapter(id, back) {
    const ch = CHAPTERS.find((c) => c.id === id); if (!ch) return;
    get().play(ch.beats(), { label: id === 'prologue' ? 'Skip the prologue?' : 'Leave this chapter?', onDone: () => { if (id === 'prologue') mark(); if (back) back(); } });
}

// ---------------------------------------------------------------- chapter menu
let menu = null, sel = 0;
function buildMenu() {
    const el = document.createElement('div'); el.className = 'cs-menu cs-hidden';
    el.innerHTML = `<div class="cs-mpanel"><h2>STORY</h2><p class="cs-msub">Eight shards. One arena. Pick a chapter.</p><div class="cs-list"></div><div class="cs-mhint">↑ ↓ choose · Enter play · Esc close</div><button class="cs-mclose" type="button">✕</button></div>`;
    document.body.appendChild(el);
    const list = el.querySelector('.cs-list');
    list.innerHTML = CHAPTERS.map((c, i) => `<button type="button" class="cs-row" data-i="${i}" style="--ac:${c.color || '#f472b6'}"><i>❤</i><b>${c.title}</b><span>${c.sub}</span></button>`).join('');
    list.addEventListener('click', (e) => { const r = e.target.closest('.cs-row'); if (r) pick(+r.dataset.i); });
    list.addEventListener('pointerover', (e) => { const r = e.target.closest('.cs-row'); if (r) { sel = +r.dataset.i; paint(); } });
    el.addEventListener('pointerdown', (e) => { if (e.target === el) closeMenu(); });
    el.querySelector('.cs-mclose').addEventListener('click', closeMenu);
    window.addEventListener('keydown', (e) => {
        if (!menu || menu.classList.contains('cs-hidden') || window.__storyOn) return;
        e.stopImmediatePropagation();
        if (e.code === 'Escape') { e.preventDefault(); closeMenu(); }
        else if (e.code === 'ArrowDown' || e.code === 'KeyS') { e.preventDefault(); sel = (sel + 1) % CHAPTERS.length; paint(true); }
        else if (e.code === 'ArrowUp' || e.code === 'KeyW') { e.preventDefault(); sel = (sel - 1 + CHAPTERS.length) % CHAPTERS.length; paint(true); }
        else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyZ') { e.preventDefault(); if (!e.repeat) pick(sel); }
    }, true);
    return el;
}
function paint(scroll) { const rows = menu.querySelectorAll('.cs-row'); rows.forEach((r, i) => r.classList.toggle('on', i === sel)); if (scroll) rows[sel].scrollIntoView({ block: 'nearest' }); }
export function openMenu() { if (!menu) menu = buildMenu(); menu.classList.remove('cs-hidden'); paint(true); }
function closeMenu() { if (menu) menu.classList.add('cs-hidden'); }
function pick(i) { closeMenu(); playChapter(CHAPTERS[i].id, openMenu); }

// ---------------------------------------------------------------- stage card at match start
let cardEl = null, cardTimer = 0, lastCard = 0;
function showCard(kicker, name, line) {
    if (!cardEl) { cardEl = document.createElement('div'); cardEl.id = 'stageCard'; document.body.appendChild(cardEl); }
    clearTimeout(cardTimer); cardEl.className = '';
    const plain = String(line).replace(/\{p\d*\}/g, '');
    cardEl.innerHTML = `<small>${kicker}</small><b>${name}</b><p></p>`;
    const p = cardEl.querySelector('p'); let n = 0; void cardEl.offsetWidth; cardEl.classList.add('on');
    const tick = () => { n += 2; p.textContent = plain.slice(0, n); if (n < plain.length && cardEl.classList.contains('on')) cardTimer = setTimeout(tick, 22); else cardTimer = setTimeout(() => cardEl.classList.remove('on'), 3600); };
    cardTimer = setTimeout(tick, 350);
}
function onCountdown() {
    const now = performance.now(); if (now - lastCard < 2500 || window.__storyOn || S.demo) return; lastCard = now;
    if (S.race && S.race.name) showCard('RACE', S.race.name, TRACK_LORE[S.race.name] || '');
    else { const l = STAGE_LORE[S.theme] || STAGE_LORE.frontier; showCard('STAGE', l.name, l.line); }
}

// ---------------------------------------------------------------- init
export function initStory() {
    window.__cbgStory = {
        shouldIntro: () => !storySeen(),
        intro: (cb) => get().play(PROLOGUE, { label: 'Skip the story?', onDone: () => { mark(); cb(); } }),
    };
    const btn = document.getElementById('storyBtnStart'); if (btn) btn.addEventListener('click', (e) => { e.stopPropagation(); openMenu(); });
    const cs = document.getElementById('countdownScreen');
    if (cs) new MutationObserver(() => { if (!cs.classList.contains('hidden')) onCountdown(); }).observe(cs, { attributes: true, attributeFilter: ['class'] });
    // rotating lore lines under the title
    const tip = document.getElementById('cbgTip'), start = document.getElementById('startScreen');
    if (tip) { let last = -1; const roll = () => { if (start && start.classList.contains('hidden')) return; let i; do { i = (Math.random() * TIPS.length) | 0; } while (i === last && TIPS.length > 1); last = i; tip.classList.remove('on'); setTimeout(() => { tip.textContent = TIPS[i]; tip.classList.add('on'); }, 450); }; roll(); setInterval(roll, 11000); }
    window.__cbgStoryPlayer = get;                                    // for tests
}

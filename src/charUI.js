// Character select: every character is a half-profile card. The whole card is the select button;
// the Info button on it shows what the character does.
import { CHAR_IDS, CHARS, getMyChar, setMyChar, portraitSVG } from './characters.js';
import { perksFor } from './meta.js';
import { BEARER, bondsOf, WHO_NAME, DRILLER } from './story/lore.js';
import { drillerSVG } from './story/driller.js';
import { playChapter } from './story/ui.js';

const ACCENTS = { luminent: '#22d3ee', bulwark: '#60a5fa', zephyr: '#34d399', ember: '#fb923c', tide: '#38bdf8', volt: '#facc15', umbra: '#a78bfa', terra: '#a8a29e', driller: '#f59e0b' };

export class CharUI {
    constructor({ root, openBtn, onTry, onSort }) {
        this.onTry = onTry || null; this.onSort = onSort || null;
        this.el = document.createElement('div');
        this.el.className = 'lm-modal lm-hidden';
        this.el.innerHTML = `<div class="lm-panel" role="dialog" aria-label="Characters">
            <div class="lm-head"><h2>Characters</h2><button class="lm-x" data-close aria-label="Close">✕</button></div>
            <div class="lm-body"><p class="lm-note">Pick who you fight as. Bots in Easy / Medium / Hard and training use your character. Melee hitboxes are identical; characters differ in walk speed, jumps, how much knockback they take (slow ones take less, fast ones more), their five F specials, and how they look. In a custom match the host can pick a character for each bot.</p>
            <div class="ch-grid" data-grid></div></div></div>`;
        root.appendChild(this.el);
        this.grid = this.el.querySelector('[data-grid]');
        this.open_ = new Set();
        this.el.addEventListener('click', (e) => {
            if (e.target === this.el || e.target.closest('[data-close]')) return this.hide();
            const info = e.target.closest('[data-info]');
            if (info) { e.stopPropagation(); const id = info.dataset.info; if (this.open_.has(id)) this.open_.delete(id); else this.open_.add(id); this.render(); return; }
            const sortBtn = e.target.closest('[data-sort]');
            if (sortBtn) { e.stopPropagation(); if (this.onSort) this.onSort(sortBtn.dataset.sort); return; }
            const storyBtn = e.target.closest('[data-story]');
            if (storyBtn) { e.stopPropagation(); const id = storyBtn.dataset.story; this.hide(); playChapter(id, () => this.open()); return; }
            const tryBtn = e.target.closest('[data-try]');
            if (tryBtn) { e.stopPropagation(); setMyChar(tryBtn.dataset.try); this.hide(); if (this.onTry) this.onTry(tryBtn.dataset.try); return; }
            const card = e.target.closest('[data-pick]');
            if (card) { setMyChar(card.dataset.pick); this.render(); }
        });
        this.el.addEventListener('keydown', (e) => { e.stopPropagation(); if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-pick]')) { e.preventDefault(); setMyChar(e.target.dataset.pick); this.render(); } });
        if (openBtn) openBtn.addEventListener('click', (e) => { e.stopPropagation(); this.open(); });
    }
    open() { this.el.classList.remove('lm-hidden'); this.render(); }
    hide() { this.el.classList.add('lm-hidden'); }
    render() {
        const mine = getMyChar();
        this.grid.innerHTML = CHAR_IDS.map((id) => {
            const c = CHARS[id], on = id === mine, acc = ACCENTS[id];
            const spd = Math.round(c.walk * 100);
            return `<div class="ch-card${on ? ' on' : ''}" style="--ac:${acc}">
                <div class="ch-pick" role="button" tabindex="0" data-pick="${id}" aria-pressed="${on}" aria-label="Select ${c.name}">
                    <div class="ch-art">${portraitSVG(id, acc)}</div>
                    <div class="ch-meta"><b>${c.name}</b><span>${c.role}</span>
                        <div class="ch-bar" title="Walk speed ${spd}%"><i style="width:${Math.min(100, spd / 1.4)}%"></i></div></div>
                    ${on ? '<em class="ch-tag">Equipped</em>' : ''}
                    <button class="lm-btn lm-btn-ghost lm-mini ch-info ch-sort" data-sort="${id}" style="right:64px" title="Equip perks">Sort${perksFor(id).length ? ' ' + perksFor(id).length + '/2' : ''}</button>
                    <button class="lm-btn lm-btn-ghost lm-mini ch-info" data-info="${id}" aria-expanded="${this.open_.has(id)}">${this.open_.has(id) ? 'Hide' : 'Info'}</button>
                </div>
                ${this.open_.has(id) ? `<div class="ch-desc">
                    <div class="ch-intro"><p>${c.desc}</p><button type="button" class="lm-btn lm-mini ch-try" data-try="${id}">Try in tutorial</button></div>
                    ${(BEARER[id] || (id === 'driller' ? DRILLER : null)) ? `<div class="ch-story"><em>${(BEARER[id] || DRILLER).title}</em><p>${(BEARER[id] || DRILLER).story}</p><button type="button" class="lm-btn lm-mini lm-btn-ghost" data-story="${id}">Watch their story</button></div>` : ''}
                    ${bondsOf(id).length ? `<div class="ch-bonds">${bondsOf(id).map((b) => { const o = b.a === id ? b.b : b.a; return `<div class="ch-bond"><b>${WHO_NAME[o]}</b> · ${b.kind}<br><i>+</i> ${b.pro}<br><u>−</u> ${b.con}</div>`; }).join('')}<button type="button" class="lm-btn lm-mini lm-btn-ghost" data-story="circle:${id}">Watch how they connect</button></div>` : ''}
                    <small>Walk ${spd}% · ${c.jumps} air jumps · takes ${Math.round(c.kb * 100)}% knockback</small>
                    <span class="ch-sp">${c.specials.map(s => `<b>${s.key}: ${s.name}</b> — ${s.desc}`).join('<br>')}</span>
                </div>` : ''}
            </div>`;
        }).join('');
    }
    soonCard() {
        const on = this.open_.has('driller');
        return `<div class="ch-card ch-soon" style="--ac:#f59e0b">
            <div class="ch-pick" aria-label="The Driller, coming soon">
                <div class="ch-art">${drillerSVG('#f59e0b')}</div>
                <div class="ch-meta"><b>The Driller</b><span>Driller · human</span><div class="ch-bar"><i style="width:34%"></i></div></div>
                <em class="ch-tag">Upcoming</em>
                <button class="lm-btn lm-btn-ghost lm-mini ch-info" data-info="driller">${on ? 'Hide' : 'Info'}</button>
            </div>
            ${on ? `<div class="ch-desc"><div class="ch-intro"><p>${DRILLER.story}</p></div>
                <span class="ch-sp"><b>Planned kit</b> — his right arm is a brass drill. Slow to start, impossible to stop: long, committed drill moves that bore through shields, dig under the stage to pop up elsewhere, and charge up the longer he spins. Not playable yet.</span>
                <div class="ch-story" style="--ac:#f59e0b"><button type="button" class="lm-btn lm-mini lm-btn-ghost" data-story="driller">Read his story</button></div></div>` : ''}
        </div>`;
    }
}

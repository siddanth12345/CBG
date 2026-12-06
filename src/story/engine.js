// The story player: a full-screen overlay with an animated canvas scene and an Undertale-style text box.
// Text only: no audio. Enter / Space / click / tap = next (or finish the line that is being typed).
import { SCENES, preload, chooseLayout, ORDER, img } from './scenes.js';
import { ACCENT, WHO_NAME, CHOSEN } from './lore.js';
import { CHARS, getMyChar, setMyChar, portraitSVG } from '../characters.js';
import { drillerSVG } from './driller.js';

const SPEED = 34;                                   // ms per letter
const keyOf = (b) => b.sc + (b.sc === 'bearer' ? ':' + (b.ch || '') : '');

function parse(s) {
    const out = []; let hl = false, sh = false, i = 0;
    while (i < s.length) {
        const c = s[i];
        if (c === '{') { const j = s.indexOf('}', i); const tag = s.slice(i + 1, j); i = j + 1; if (tag === 'shake') sh = true; else if (tag === '/shake') sh = false; else if (tag[0] === 'p') out.push({ pause: tag.length > 1 ? +tag.slice(1) : 380 }); continue; }
        if (c === '*') { hl = !hl; i++; continue; }
        out.push({ ch: c, hl, sh }); i++;
    }
    return out;
}
const esc = (c) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '&' ? '&amp;' : c);
function html(tokens, n) {
    let s = '';
    for (let i = 0; i < n; i++) {
        const t = tokens[i]; if (t.pause) continue;
        if (t.ch === '\n') { s += '<br>'; continue; }
        const c = esc(t.ch);
        s += t.hl ? `<b>${c}</b>` : t.sh ? `<span class="cs-sh" style="animation-delay:${(i % 7) * -0.07}s">${c}</span>` : c;
    }
    return s;
}

export class StoryPlayer {
    constructor() {
        this.beats = []; this.i = -1; this.active = false; this.manual = false; this.mem = {};
        const el = this.el = document.createElement('div');
        el.id = 'cbgStory'; el.className = 'cs-root cs-hidden'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Story');
        el.innerHTML = `<canvas class="cs-cv"></canvas><div class="cs-vig"></div>
            <button class="cs-skip" type="button">SKIP ▸▸</button>
            <div class="cs-box"><div class="cs-name"></div><div class="cs-face"></div><div class="cs-txt"></div><i class="cs-more">▼</i></div>
            <div class="cs-confirm cs-hidden"><div class="cs-cbox"><p></p><div class="cs-opts"><button type="button" data-yes>Yes</button><button type="button" data-no>No</button></div></div></div>`;
        document.body.appendChild(el);
        this.cv = el.querySelector('.cs-cv'); this.ctx = this.cv.getContext('2d');
        this.box = el.querySelector('.cs-box'); this.txt = el.querySelector('.cs-txt'); this.face = el.querySelector('.cs-face'); this.nameEl = el.querySelector('.cs-name'); this.more = el.querySelector('.cs-more');
        this.conf = el.querySelector('.cs-confirm'); this.skipBtn = el.querySelector('.cs-skip');
        el.addEventListener('pointerdown', (e) => this.pointer(e));
        this.skipBtn.addEventListener('pointerdown', (e) => { e.stopPropagation(); this.askSkip(); });
        this.conf.addEventListener('pointerdown', (e) => e.stopPropagation());
        this.conf.querySelector('[data-yes]').addEventListener('click', () => { this.conf.classList.add('cs-hidden'); this.confirming = false; this.finish(true); });
        this.conf.querySelector('[data-no]').addEventListener('click', () => { this.conf.classList.add('cs-hidden'); this.confirming = false; this.openedAt = performance.now(); });
        window.addEventListener('keydown', (e) => this.key(e), true);
        window.addEventListener('resize', () => this.resize());
    }

    // ---------------------------------------------------------------- lifecycle
    play(beats, { onDone, label = 'Skip the story?' } = {}) {
        if (this.active) return;
        preload(); this.beats = beats; this.onDone = onDone; this.skipLabel = label; this.mem = {}; this.active = true; this.confirming = false; this.choosing = false;
        this.st = { t: 0, ct: 0, cue: '', ch: null, chT: 0, typing: false, sel: Math.max(0, ORDER.indexOf(getMyChar())), picked: null, pickT: 0 };
        this.key_ = null; this.fade = { ph: 'in', t: 0 }; this.i = -1; this.cur = null; this.tokens = []; this.idx = 0;
        window.__storyOn = true; this.el.classList.remove('cs-hidden'); this.box.classList.add('cs-off'); this.nameEl.classList.add('cs-off');
        this.conf.classList.add('cs-hidden'); this.openedAt = performance.now(); this.resize(); this.last = performance.now();
        this.enter(0);
        const loop = (now) => { if (!this.active) return; if (!this.manual) { const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; if (!document.hidden) this.step(dt); } requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
    }
    finish(skipped) {
        if (!this.active) return;
        this.active = false; window.__storyOn = false; this.el.classList.add('cs-hidden'); this.mem = {};
        const cb = this.onDone; this.onDone = null; if (cb) cb(!!skipped);
    }
    resize() {
        const dpr = Math.min(window.devicePixelRatio || 1, 1.5), w = window.innerWidth, h = window.innerHeight;
        this.w = w; this.h = h; this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr); this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    // ---------------------------------------------------------------- beats
    enter(i) {
        if (i >= this.beats.length) return this.finish(false);
        const b = this.beats[i], k = keyOf(b); this.i = i; this.pending = b;
        if (k !== this.key_ && this.key_ !== null) { this.fade = { ph: 'out', t: 0 }; this.box.classList.add('cs-off'); this.nameEl.classList.add('cs-off'); }
        else this.apply(b);
    }
    apply(b) {                                                   // the beat's scene is on screen: set its cue and start the text
        const k = keyOf(b), st = this.st;
        if (k !== this.key_) { this.key_ = k; st.t = 0; st.chT = 0; st.ct = 0; this.mem[b.sc] = null; }
        if (b.cue !== st.cue) { st.cue = b.cue; st.ct = 0; }
        st.ch = b.ch || null; st.pair = b.pair || null; st.focus = b.focus || null; this.cur = b;
        if (b.choose) return this.startChoose();
        this.say(b.who, b.say);
    }
    say(who, text, instant = false) {
        this.tokens = parse(text); this.idx = instant ? this.tokens.length : 0; this.wait = 250; this.speaker = who;
        this.box.classList.remove('cs-off'); this.nameEl.classList.toggle('cs-off', !who);
        this.box.style.setProperty('--ac', who ? ACCENT[who] || '#fff' : '#fff');
        this.nameEl.textContent = who ? WHO_NAME[who] || '' : ''; this.nameEl.style.color = who ? ACCENT[who] : '#fff';
        this.face.innerHTML = !who ? '' : who === 'voice' ? '<div class="cs-eye"><i></i></div>' : who === 'driller' ? drillerSVG() : portraitSVG(who, ACCENT[who]);
        this.box.classList.toggle('cs-hasface', !!who); this.shown = -1; this.more.style.opacity = 0; this.renderText();
    }
    renderText() { if (this.shown === this.idx) return; this.shown = this.idx; this.txt.innerHTML = html(this.tokens, this.idx); }
    typed() { return this.idx >= this.tokens.length; }
    next() {
        if (!this.active || this.confirming || this.fade.ph === 'out') return;
        if (this.choosing) return this.confirmChoose();
        if (!this.typed()) { this.idx = this.tokens.length; this.renderText(); return; }
        if (this.afterPick) { this.afterPick = false; this.st.picked = null; }
        this.enter(this.i + 1);
    }

    // ---------------------------------------------------------------- choose your shard
    startChoose() {
        this.choosing = true; this.tokens = []; this.idx = 0; this.showChoice();
    }
    showChoice() {
        const id = ORDER[this.st.sel], c = CHARS[id];
        this.speaker = id; this.tokens = parse(`*${c.name}*  ·  ${c.role}`); this.idx = this.tokens.length; this.renderText();
        this.box.classList.remove('cs-off'); this.box.classList.add('cs-hasface'); this.box.style.setProperty('--ac', ACCENT[id]);
        this.face.innerHTML = portraitSVG(id, ACCENT[id]); this.nameEl.classList.add('cs-off'); this.more.style.opacity = 0;
    }
    confirmChoose() {
        const id = ORDER[this.st.sel]; setMyChar(id); this.choosing = false; this.st.picked = id; this.st.pickT = 0; this.afterPick = true;
        this.say(id, CHOSEN[id]);
    }
    moveChoice(d) { if (!this.choosing) return; this.st.sel = (this.st.sel + d + ORDER.length) % ORDER.length; this.showChoice(); }

    // ---------------------------------------------------------------- input
    askSkip() {
        if (this.confirming || !this.active) return;
        this.confirming = true; this.confSel = 1; this.conf.querySelector('p').textContent = this.skipLabel; this.conf.classList.remove('cs-hidden'); this.paintConf();
    }
    paintConf() { this.conf.querySelector('[data-yes]').classList.toggle('on', this.confSel === 0); this.conf.querySelector('[data-no]').classList.toggle('on', this.confSel === 1); }
    key(e) {
        if (!this.active) return;
        e.stopImmediatePropagation(); e.preventDefault();
        if (e.repeat && !this.choosing && e.code !== 'Enter') return;
        if (performance.now() - this.openedAt < 450) return;
        const c = e.code;
        if (this.confirming) {
            if (c === 'ArrowLeft' || c === 'ArrowRight' || c === 'ArrowUp' || c === 'ArrowDown' || c === 'KeyA' || c === 'KeyD') { this.confSel = 1 - this.confSel; this.paintConf(); }
            else if (c === 'Enter' || c === 'Space' || c === 'KeyZ') this.conf.querySelector(this.confSel === 0 ? '[data-yes]' : '[data-no]').click();
            else if (c === 'Escape') this.conf.querySelector('[data-no]').click();
            return;
        }
        if (c === 'Escape') return this.askSkip();
        if (this.choosing && (c === 'ArrowLeft' || c === 'KeyA')) return this.moveChoice(-1);
        if (this.choosing && (c === 'ArrowRight' || c === 'KeyD')) return this.moveChoice(1);
        if (c === 'Enter' || c === 'NumpadEnter' || c === 'Space' || c === 'KeyZ' || c === 'ArrowRight' || c === 'ArrowDown') { if (!e.repeat) this.next(); }
    }
    pointer(e) {
        if (!this.active || this.confirming) return;
        if (performance.now() - this.openedAt < 450) return;
        if (this.choosing) {
            const L = chooseLayout(this.w, this.h), hit = L.map((s, i) => ({ i, d: Math.hypot(e.clientX - s.x, e.clientY - s.y) })).filter((o) => o.d < 48).sort((a, b) => a.d - b.d)[0];
            if (hit) { if (hit.i === this.st.sel) this.confirmChoose(); else { this.st.sel = hit.i; this.showChoice(); } return; }
            if (e.target.closest('.cs-box')) this.confirmChoose();
            return;
        }
        this.next();
    }

    // ---------------------------------------------------------------- frame
    step(dt) {
        const st = this.st; if (!st) return;
        st.t += dt; st.ct += dt; st.chT += dt; if (st.picked) st.pickT += dt;
        const f = this.fade;
        if (f.ph === 'out') { f.t += dt; if (f.t >= 0.35) { f.ph = 'in'; f.t = 0; this.apply(this.pending); } }
        else if (f.ph === 'in') { f.t += dt; if (f.t >= 0.5) f.ph = 'none'; }
        // typewriter
        let d = dt * 1000;
        if (this.tokens && !this.choosing) {
            while (d > 0 && this.idx < this.tokens.length && f.ph !== 'out') {
                if (this.wait > 0) { const u = Math.min(this.wait, d); this.wait -= u; d -= u; if (this.wait > 0) break; continue; }
                const tk = this.tokens[this.idx++]; if (tk.pause) { this.wait = tk.pause; continue; }
                const nx = this.tokens[this.idx]; this.wait = tk.ch === ' ' || tk.ch === '\n' ? 8 : SPEED;
                if ('.!?'.includes(tk.ch) && (!nx || nx.ch === ' ' || nx.ch === '\n')) this.wait += 160; else if (tk.ch === ',') this.wait += 70;
            }
            this.renderText();
        }
        st.typing = !!this.tokens && this.idx < this.tokens.length && !this.choosing;
        this.more.style.opacity = this.typed() && !this.choosing && f.ph !== 'out' && this.cur ? 1 : 0;
        this.draw(dt);
    }
    draw(dt) {
        const { ctx, w, h, st } = this, name = this.key_ ? this.key_.split(':')[0] : null, sc = name && SCENES[name];
        ctx.clearRect(0, 0, w, h); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
        if (sc) {
            if (!this.mem[name]) { this.mem[name] = {}; if (sc.init) sc.init(this.mem[name]); }
            try { sc.draw(ctx, w, h, st, this.mem[name], dt); } catch (err) { console.error('story scene', name, err); }
        }
        const f = this.fade, a = f.ph === 'out' ? Math.min(1, f.t / 0.35) : f.ph === 'in' ? 1 - Math.min(1, f.t / 0.5) : 0;
        if (a > 0) { ctx.fillStyle = `rgba(0,0,0,${a})`; ctx.fillRect(0, 0, w, h); }
    }
    // test helper: jump straight to a beat with no fade
    jump(i) { this.fade = { ph: 'none', t: 0 }; this.key_ = null; this.beats[i] && (this.pending = this.beats[i]); this.i = i; this.apply(this.beats[i]); this.idx = this.tokens.length; this.renderText(); }
}

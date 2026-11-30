// Energetic industrial BGM + punchy Smash-style SFX. Music/SFX volume buses (0–1).
const VOL_KEY = 'cbg.vol';
const loadVol = () => {
    try {
        const v = JSON.parse(localStorage.getItem(VOL_KEY) || '{}');
        return {
            music: Math.max(0, Math.min(1, v.music != null ? +v.music : 0.8)),
            sfx: Math.max(0, Math.min(1, v.sfx != null ? +v.sfx : 0.9)),
        };
    } catch (e) { return { music: 0.8, sfx: 0.9 }; }
};
const saveVol = (v) => { try { localStorage.setItem(VOL_KEY, JSON.stringify(v)); } catch (e) { /* blocked */ } };

const BGM = {
    title: 'audio/bgm/01_title_start_screen.wav?v=9',
    duel: 'audio/bgm/02_duel_1v1.wav?v=9',
    training: 'audio/bgm/07_training.wav?v=9',
    frontier: 'audio/bgm/03_stage_frontier.wav?v=9',
    frontier_big: 'audio/bgm/04_stage_frontier_big.wav?v=9',
    horizon: 'audio/bgm/05_stage_horizon.wav?v=9',
    horizon_big: 'audio/bgm/06_stage_horizon_big.wav?v=9',
};

export class SoundEngine {
    constructor() {
        this._ctx = null;
        this.muted = false;                       // SFX only (showcase); music still plays
        this._vol = loadVol();
        this._sfxGain = null;
        this._music = null;
        this._musicKey = null;
        this._musicUnlocked = false;
    }
    get ctx() { return this.muted ? null : this._ctx; }
    get musicVolume() { return this._vol.music; }
    get sfxVolume() { return this._vol.sfx; }

    setMusicVolume(v) {
        this._vol.music = Math.max(0, Math.min(1, +v || 0));
        saveVol(this._vol);
        this._applyMusicVol();
    }
    /** the Music slider: gain + element volume + mute; at 0 the track is paused outright so nothing can leak through */
    _applyMusicVol() {
        const v = this._vol.music;
        if (this._musicGain) this._musicGain.gain.value = v;
        const a = this._music; if (!a) return;
        try { a.volume = a._hooked ? 1 : v; a.muted = v <= 0.001; } catch (e) { /* */ }
        if (v <= 0.001) { if (!a.paused) a.pause(); }
        else if (a.paused && this._musicUnlocked) a.play().catch(() => {});
    }
    /** route the music through Web Audio so the Music slider works everywhere (iPhones ignore HTMLAudio.volume) */
    _hookMusic(a) {
        if (!a || a._hooked || !this._ctx) return;
        try {
            const src = this._ctx.createMediaElementSource(a);
            if (!this._musicGain) { this._musicGain = this._ctx.createGain(); this._musicGain.connect(this._ctx.destination); }
            this._musicGain.gain.value = this._vol.music;
            src.connect(this._musicGain); a._hooked = true; a.volume = 1;
        } catch (e) { /* keep plain HTMLAudio volume */ }
    }
    setSfxVolume(v) {
        this._vol.sfx = Math.max(0, Math.min(1, +v || 0));
        saveVol(this._vol);
        if (this._sfxGain) this._sfxGain.gain.value = this._vol.sfx;
    }

    init() {
        if (!this._ctx) {
            this._ctx = new (window.AudioContext || window.webkitAudioContext)();
            this._sfxGain = this._ctx.createGain();
            this._sfxGain.gain.value = this._vol.sfx;
            this._sfxGain.connect(this._ctx.destination);
        }
        if (this._ctx.state === 'suspended') this._ctx.resume();
        this._musicUnlocked = true;
        // retry title if we failed autoplay earlier
        this._hookMusic(this._music);
        if (this._music && this._music.paused && this._vol.music > 0.001) this._music.play().catch(() => {});
    }

    dest() {
        if (!this._ctx) return null;
        return this._sfxGain || this._ctx.destination;
    }

    playMusic(key, { loop = true } = {}) {
        const src = BGM[key];
        if (!src) return;
        // already playing this track
        if (this._musicKey === key && (this._bufSrc || this._bufPending)) return;
        if (this._musicKey === key && this._music && !this._music.paused) return;
        // same track paused (autoplay block) → just try play again
        if (this._musicKey === key && this._music) {
            this._applyMusicVol();
            if (this._vol.music > 0.001) this._music.play().then(() => { this._musicUnlocked = true; }).catch(() => {});
            return;
        }
        this.stopMusic();
        this._musicKey = key;
        if (this._ctx && this._ctx.state !== 'closed') { this._bufPending = true; this._playBuffer(key, src, loop); return; }     // decoded + looped by Web Audio: gapless and off the main thread (no stutter)
        this._playElement(key, src, loop);
    }
    async _playBuffer(key, src, loop) {
        const ctx = this._ctx;
        try {
            let buf = (this._bufs || (this._bufs = new Map())).get(key);
            if (!buf) { const r = await fetch(src); if (!r.ok) throw new Error('http'); buf = await ctx.decodeAudioData(await r.arrayBuffer()); this._bufs.set(key, buf); }
            if (this._musicKey !== key || !this._bufPending) return;
            if (!this._musicGain) { this._musicGain = ctx.createGain(); this._musicGain.connect(ctx.destination); }
            this._musicGain.gain.value = this._vol.music;
            const s = ctx.createBufferSource(); s.buffer = buf; s.loop = loop; s.connect(this._musicGain); s.start(0);
            this._bufSrc = s; this._bufPending = false;
        } catch (e) {
            this._bufPending = false;
            if (this._musicKey === key) this._playElement(key, src, loop);          // fetch blocked (preview sandbox) or decode failed: plain audio element
        }
    }
    _playElement(key, src, loop) {
        const a = new Audio(src);
        a.loop = loop;
        a.volume = this._vol.music;
        a.preload = 'auto';
        a.muted = this._vol.music <= 0.001;
        const tryPlay = () => this._vol.music <= 0.001 ? Promise.resolve() : a.play().then(() => { this._musicUnlocked = true; }).catch(() => {});
        a.addEventListener('canplaythrough', tryPlay, { once: true });
        tryPlay();
        this._music = a;
        this._hookMusic(a);
    }
    stopMusic() {
        this._bufPending = false;
        if (this._bufSrc) { try { this._bufSrc.stop(); this._bufSrc.disconnect(); } catch (e) { /* */ } this._bufSrc = null; }
        if (this._music) {
            try { this._music.pause(); this._music.removeAttribute('src'); this._music.load(); } catch (e) { /* */ }
            this._music = null;
        }
        this._musicKey = null;
    }
    musicForMap(map) {
        map = String(map || '').replace(/H$/, '');            // hazard versions use the music of the base map
        if (map === 'horizon') return 'horizon';
        if (map === 'bighorizon') return 'horizon_big';
        if (map === 'big') return 'frontier_big';
        return 'frontier';
    }

    playF(char, slot) {
        if (this._vol.sfx <= 0 || this.muted) return;
        const name = { n: 'neutral', s: 'side', u: 'up', dg: 'down_ground', da: 'down_air' }[slot] || slot;
        this._sample('f/' + char + '_' + slot + '_' + name, 1, 'f');
    }

    /** play a pre-rendered effect (audio/sfx/*.wav, audio/f/*.wav). Cloned from one preloaded element so rapid repeats overlap; very fast repeats are thinned. */
    _sample(name, gain = 1, dir = 'sfx') {
        if (this.muted || this._vol.sfx <= 0) return false;
        const key = name.includes('/') ? name : dir + '/' + name;
        const now = performance.now();
        this._sfxLast = this._sfxLast || {}; this._sfxEls = this._sfxEls || {};
        if (now - (this._sfxLast[key] || 0) < 35) return true;
        this._sfxLast[key] = now;
        let a = this._sfxEls[key];
        if (!a) { a = new Audio('audio/' + key + '.wav?v=9'); a.preload = 'auto'; this._sfxEls[key] = a; }
        try { const c = a.cloneNode(true); c.volume = Math.max(0, Math.min(1, this._vol.sfx * gain)); c.play().catch(() => {}); } catch (e) { /* */ }
        return true;
    }

    // ---- punchy Smash-like SFX (short, sharp, filtered) ----
    _tone({ type = 'square', f0 = 220, f1 = null, dur = 0.1, vol = 0.22, filter = 2800 }) {
        if (!this.ctx || this._vol.sfx <= 0) return;
        const t0 = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filt = this.ctx.createBiquadFilter();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, t0);
        if (f1 != null) osc.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t0 + dur);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(filter, t0);
        filt.frequency.exponentialRampToValueAtTime(Math.max(200, filter * 0.4), t0 + dur);
        const v = vol * this._vol.sfx;
        gain.gain.setValueAtTime(v, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        osc.connect(filt); filt.connect(gain); gain.connect(this.dest());
        osc.start(t0); osc.stop(t0 + dur + 0.02);
    }
    _noise(dur = 0.08, vol = 0.15, filter = 2000) {
        if (!this.ctx || this._vol.sfx <= 0) return;
        const t0 = this.ctx.currentTime;
        const n = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
        const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / n * 5);
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        const filt = this.ctx.createBiquadFilter();
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(filter, t0);
        filt.Q.setValueAtTime(0.8, t0);
        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(vol * this._vol.sfx, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
        src.connect(filt); filt.connect(gain); gain.connect(this.dest());
        src.start(t0); src.stop(t0 + dur);
    }

    playCount(go = false) {                          // 3 · 2 · 1 beeps, and a longer rising tone for GO
        if (go) { this._tone({ type: 'triangle', f0: 523, f1: 1046, dur: 0.5, vol: 0.26, filter: 4200 }); this._tone({ type: 'sine', f0: 262, f1: 523, dur: 0.5, vol: 0.18, filter: 3000 }); }
        else this._tone({ type: 'sine', f0: 440, f1: 440, dur: 0.14, vol: 0.24, filter: 3500 });
    }
    playJump() {
        if (this._sample('jump', 0.85)) return;
        this._tone({ type: 'square', f0: 280, f1: 520, dur: 0.09, vol: 0.16, filter: 3200 });
        this._noise(0.04, 0.06, 2500);
    }
    playDash() {
        if (this._sample('dash', 0.9)) return;
        this._tone({ type: 'sawtooth', f0: 200, f1: 480, dur: 0.11, vol: 0.18, filter: 2200 });
        this._noise(0.07, 0.12, 1800);
    }
    playHit(heavy = false) {
        if (this._sample(heavy ? 'hit_heavy' : 'hit_light', heavy ? 1 : 0.9)) return;
        if (heavy) {
            this._tone({ type: 'square', f0: 140, f1: 55, dur: 0.2, vol: 0.32, filter: 1200 });
            this._noise(0.16, 0.22, 900);
            this._tone({ type: 'sine', f0: 80, f1: 40, dur: 0.25, vol: 0.2, filter: 600 });
        } else {
            this._tone({ type: 'square', f0: 260, f1: 110, dur: 0.09, vol: 0.22, filter: 2400 });
            this._noise(0.06, 0.14, 2000);
        }
    }
    playGrab() {
        if (this._sample('grab', 0.9)) return;
        this._tone({ type: 'square', f0: 320, f1: 160, dur: 0.12, vol: 0.18, filter: 2000 });
    }
    playThrow() {
        if (this._sample('throw', 0.9)) return;
        this._tone({ type: 'sawtooth', f0: 300, f1: 700, dur: 0.14, vol: 0.22, filter: 2800 });
        this._noise(0.08, 0.1, 2200);
    }
    playShield() {
        if (this._sample('shield', 0.8)) return;
        this._tone({ type: 'triangle', f0: 520, f1: 400, dur: 0.06, vol: 0.12, filter: 3000 });
    }
    playHoming() {
        if (this._sample('homing', 0.95)) return;
        this._tone({ type: 'sawtooth', f0: 300, f1: 1800, dur: 0.4, vol: 0.2, filter: 4000 });
    }
    // ---- sounds for the newer moves (synthesised: no sample files needed)
    playSpear() {                                   // sword goes through someone: metal ring + wet thud
        this._tone({ type: 'sawtooth', f0: 900, f1: 260, dur: 0.14, vol: 0.2, filter: 3400 });
        this._tone({ type: 'square', f0: 120, f1: 50, dur: 0.18, vol: 0.26, filter: 700 });
        this._noise(0.1, 0.16, 2600);
    }
    playBurst() {                                   // sword lands: big low boom with a crack on top
        this._tone({ type: 'sine', f0: 95, f1: 28, dur: 0.5, vol: 0.4, filter: 500 });
        this._tone({ type: 'sawtooth', f0: 240, f1: 60, dur: 0.3, vol: 0.28, filter: 1400 });
        this._noise(0.35, 0.3, 1100);
    }
    playZap() {                                     // Volt teleports: electric chirp
        this._tone({ type: 'sawtooth', f0: 2400, f1: 380, dur: 0.12, vol: 0.18, filter: 5200 });
        this._tone({ type: 'square', f0: 1200, f1: 2600, dur: 0.06, vol: 0.12, filter: 5200 });
        this._noise(0.09, 0.14, 4200);
    }
    playStomp() {                                   // Bulwark lands
        this._tone({ type: 'sine', f0: 110, f1: 45, dur: 0.22, vol: 0.34, filter: 500 });
        this._noise(0.1, 0.18, 800);
    }
    playParry() {                                   // counter connects: bright metal clang
        this._tone({ type: 'triangle', f0: 1500, f1: 980, dur: 0.22, vol: 0.2, filter: 6000 });
        this._tone({ type: 'square', f0: 760, f1: 520, dur: 0.1, vol: 0.14, filter: 3800 });
        this._noise(0.05, 0.14, 5000);
    }
    playStab() {                                    // the counter's stab-and-pull
        this._tone({ type: 'sawtooth', f0: 600, f1: 160, dur: 0.16, vol: 0.2, filter: 2600 });
        this._noise(0.14, 0.18, 1500);
    }
    playKO() {
        if (this._sample('ko', 1)) return;
        this._tone({ type: 'sawtooth', f0: 180, f1: 35, dur: 0.55, vol: 0.35, filter: 1000 });
        this._noise(0.4, 0.25, 700);
    }
}

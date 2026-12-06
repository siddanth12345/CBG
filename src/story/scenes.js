// Animated canvas scenes for the story. Everything is drawn with code (no image files), so it costs nothing to download.
// Each scene is { init(m), draw(ctx, w, h, st, m) }: st = { t scene time, ct cue time, cue, ch, chT, typing, sel, picked }, m = per-scene memory.
import { portraitSVG } from '../characters.js';
import { ACCENT } from './lore.js';

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const ease = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - Math.pow(1 - clamp(t), 3);
const rng = (seed) => { let s = (seed >>> 0) || 1; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; };
const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const FONT = (px, wt = 900) => `${wt} ${Math.round(px)}px Teko, Inter, system-ui, sans-serif`;
export const ORDER = ['luminent', 'bulwark', 'zephyr', 'ember', 'tide', 'volt', 'umbra', 'terra'];

function glow(ctx, x, y, r, color, a) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rgba(color, a)); g.addColorStop(1, rgba(color, 0));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
function sky(ctx, w, h, top, bot) {
    const g = ctx.createLinearGradient(0, 0, 0, h); g.addColorStop(0, top); g.addColorStop(1, bot);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
}
const mkStars = (n, seed) => { const r = rng(seed); return Array.from({ length: n }, () => ({ x: r(), y: r(), r: 0.4 + r() * 1.4, ph: r() * TAU, sp: 0.6 + r() * 2 })); };
function stars(ctx, w, h, t, list, alpha = 1, drift = 0) {
    for (const s of list) {
        const a = (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph))) * alpha;
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.fillRect(((s.x * w + drift * s.r) % w + w) % w, s.y * h, s.r, s.r);
    }
}
const mkMount = (n, seed, amp = 0.18) => { const r = rng(seed); const pts = []; for (let i = 0; i <= n * 10; i++) pts.push(0.5 + 0.5 * Math.sin(i * 0.9 + r() * 2) * (0.4 + 0.6 * r())); return { pts, amp }; };
function mountains(ctx, w, h, mt, baseY, color, shift = 0) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, h);
    const n = mt.pts.length - 1;
    for (let i = 0; i <= n; i++) { const x = (i / n) * (w + 80) - 40 + shift; ctx.lineTo(x, baseY - mt.pts[i] * mt.amp * h); }
    ctx.lineTo(w + 80, h); ctx.closePath(); ctx.fill();
}

// ---- portraits (the same artwork as the character cards), drawn from a cached SVG
const IMG = {};
export function img(id) {
    if (IMG[id]) return IMG[id];
    const svg = portraitSVG(id, ACCENT[id] || '#22d3ee').replace('<svg viewBox', '<svg width="256" height="256" viewBox');
    const im = new Image(); im.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    return (IMG[id] = im);
}
export const preload = () => { for (const id of ORDER) img(id); };
function portrait(ctx, id, cx, cy, size, { flip = false, alpha = 1, rot = 0, sy = 1 } = {}) {
    const im = img(id); if (!im.complete || !im.naturalWidth) return;
    ctx.save(); ctx.globalAlpha = alpha; ctx.translate(cx, cy); ctx.rotate(rot); ctx.scale(flip ? -1 : 1, sy); ctx.drawImage(im, -size / 2, -size / 2, size, size); ctx.restore();
}

// ================================================================== scenes
const SC = {};

SC.void = {
    init(m) { const r = rng(7); m.d = Array.from({ length: 70 }, () => ({ x: r(), y: r(), s: 0.2 + r() * 0.6, r: 0.6 + r() * 1.6, p: r() * TAU })); },
    draw(ctx, w, h, st, m) {
        ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
        for (const d of m.d) { const y = ((d.y - st.t * 0.012 * d.s) % 1 + 1) % 1; ctx.fillStyle = `rgba(200,220,255,${0.08 + 0.12 * Math.sin(st.t * d.s + d.p) ** 2})`; ctx.beginPath(); ctx.arc(d.x * w + Math.sin(st.t * 0.3 + d.p) * 14, y * h, d.r, 0, TAU); ctx.fill(); }
    }
};

SC.star = {
    init(m) {
        m.st = mkStars(170, 11); m.mt = mkMount(4, 5, 0.16); m.mt2 = mkMount(3, 9, 0.1);
        const r = rng(21); m.cr = Array.from({ length: 16 }, (_, i) => { const pts = [[0, 0]]; let a = (i / 16) * TAU + r() * 0.3, d = 0; for (let k = 0; k < 7; k++) { a += (r() - 0.5) * 0.7; d += 0.18 + r() * 0.15; pts.push([Math.cos(a) * d, Math.sin(a) * d]); } return pts; });
        m.sh = ORDER.map((id, i) => ({ id, a: (i / 8) * TAU + 0.35 + (i % 2) * 0.12, v: 0.8 + (i % 3) * 0.18 }));
    },
    draw(ctx, w, h, st, m) {
        const { t, ct, cue } = st, burst = cue === 'burst';
        sky(ctx, w, h, '#01020a', '#0b1230');
        stars(ctx, w, h, t, m.st, 1, t * 1.5);
        const cx = w / 2, cy = h * 0.38, R = Math.min(w, h) * 0.16 * (1 + Math.min(t * 0.004, 0.08));
        const shake = cue === 'tremble' ? Math.min(ct * 0.7, 4.5) : cue === 'crack' ? 4.5 + ct * 2 : 0;
        ctx.save(); ctx.translate(Math.sin(t * 61) * shake, Math.cos(t * 47) * shake);
        const flash = burst ? clamp(1 - ct / 1.4) : 0;
        if (!burst) {
            const pulse = 1 + 0.04 * Math.sin(t * (cue === 'calm' ? 1.6 : cue === 'tremble' ? 7 : 15));
            glow(ctx, cx, cy, R * 4.2 * pulse, '#22d3ee', 0.2); glow(ctx, cx, cy, R * 2.2 * pulse, '#a5f3fc', 0.28);
            ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.translate(cx, cy); ctx.rotate(t * 0.08);
            for (let i = 0; i < 14; i++) { ctx.rotate(TAU / 14); const g = ctx.createLinearGradient(0, 0, R * 5, 0); g.addColorStop(0, 'rgba(165,243,252,.14)'); g.addColorStop(1, 'rgba(165,243,252,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(R * 0.6, -3); ctx.lineTo(R * 5, -R * 0.25); ctx.lineTo(R * 5, R * 0.25); ctx.lineTo(R * 0.6, 3); ctx.fill(); }
            ctx.restore();
            const g = ctx.createRadialGradient(cx - R * 0.25, cy - R * 0.3, R * 0.1, cx, cy, R * pulse);
            g.addColorStop(0, '#fff'); g.addColorStop(0.55, '#cffafe'); g.addColorStop(1, '#22d3ee'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * pulse, 0, TAU); ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 2; for (let k = 1; k <= 2; k++) { ctx.beginPath(); ctx.arc(cx, cy, R * (1.25 + 0.3 * k) + Math.sin(t * 2 + k) * 3, 0, TAU); ctx.stroke(); }
            const cp = cue === 'crack' ? clamp(ct / 3) : cue === 'tremble' ? clamp(ct / 6) * 0.12 : 0;
            if (cp > 0) for (const c of m.cr) {
                const upto = cp * (c.length - 1); ctx.beginPath(); ctx.moveTo(cx, cy);
                for (let i = 1; i <= Math.floor(upto) + 1 && i < c.length; i++) { const f = Math.min(1, upto - (i - 1)); const px = c[i - 1][0] + (c[i][0] - c[i - 1][0]) * f, py = c[i - 1][1] + (c[i][1] - c[i - 1][1]) * f; ctx.lineTo(cx + px * R * 1.6, cy + py * R * 1.6); }
                ctx.strokeStyle = '#0b1230'; ctx.lineWidth = 3; ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.2; ctx.stroke();
            }
            if (cue === 'crack') glow(ctx, cx, cy, R * (2 + ct), '#fff', 0.15 + 0.1 * Math.sin(t * 20));
        } else {
            glow(ctx, cx, cy, R * 3 * clamp(1 - ct / 4), '#a5f3fc', 0.25 * clamp(1 - ct / 3));
            ctx.save(); ctx.globalCompositeOperation = 'lighter';
            for (const s of m.sh) {
                const d = Math.pow(ct, 1.5) * R * 2.8 * s.v, x = cx + Math.cos(s.a) * d, y = cy + Math.sin(s.a) * d, col = ACCENT[s.id], L = Math.min(d, R * 3);
                const g = ctx.createLinearGradient(x, y, x - Math.cos(s.a) * L, y - Math.sin(s.a) * L); g.addColorStop(0, rgba(col, 0.9)); g.addColorStop(1, rgba(col, 0));
                ctx.strokeStyle = g; ctx.lineWidth = 6; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(s.a) * L, y - Math.sin(s.a) * L); ctx.stroke();
                glow(ctx, x, y, 26, col, 0.8); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill();
            }
            ctx.restore();
        }
        ctx.restore();
        mountains(ctx, w, h, m.mt2, h * 0.9, '#070b1c'); mountains(ctx, w, h, m.mt, h * 0.97, '#03050d');
        if (flash > 0) { ctx.fillStyle = `rgba(255,255,255,${flash})`; ctx.fillRect(0, 0, w, h); }
    }
};

SC.fall = {
    init(m) { m.st = mkStars(150, 31); m.m1 = mkMount(4, 3, 0.2); m.m2 = mkMount(5, 8, 0.14); m.sp = []; },
    draw(ctx, w, h, st, m, dt) {
        const t = st.t; sky(ctx, w, h, '#02030c', '#101a3e'); stars(ctx, w, h, t, m.st, 0.9);
        const gy = h * 0.8; mountains(ctx, w, h, m.m1, gy - 20, '#0a1026', -t * 2); mountains(ctx, w, h, m.m2, gy + 20, '#050816', -t * 4);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ORDER.forEach((id, i) => {
            const col = ACCENT[id], x = w * (0.1 + 0.8 * i / 7), tl = 0.4 + 0.42 * i, p = clamp((t - (tl - 1.2)) / 1.2), x0 = x + w * 0.22, y0 = -40;
            if (p > 0 && p < 1) {
                const px = x0 + (x - x0) * p, py = y0 + (gy - y0) * p, p2 = Math.max(0, p - 0.25), tx = x0 + (x - x0) * p2, ty = y0 + (gy - y0) * p2;
                const g = ctx.createLinearGradient(px, py, tx, ty); g.addColorStop(0, rgba(col, 1)); g.addColorStop(1, rgba(col, 0));
                ctx.strokeStyle = g; ctx.lineWidth = 7; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(tx, ty); ctx.stroke(); glow(ctx, px, py, 30, col, 0.9);
            }
            const a = t - tl;
            if (a > 0) {
                const ring = clamp(a / 1.2); ctx.strokeStyle = rgba(col, 0.8 * (1 - ring)); ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(x, gy, 20 + ring * 130, 6 + ring * 22, 0, 0, TAU); ctx.stroke();
                const pa = Math.min(1, a * 2) * (0.3 + 0.08 * Math.sin(t * 3 + i)), ph = h * 0.5 * Math.min(1, a * 1.4);
                const g = ctx.createLinearGradient(0, gy - ph, 0, gy); g.addColorStop(0, rgba(col, 0)); g.addColorStop(1, rgba(col, pa)); ctx.fillStyle = g; ctx.fillRect(x - 9, gy - ph, 18, ph);
                glow(ctx, x, gy, 70, col, 0.35 * Math.min(1, a * 2));
                if (Math.random() < 0.12 && dt > 0) m.sp.push({ x: x + (Math.random() - 0.5) * 18, y: gy, vy: -30 - Math.random() * 40, c: col, l: 1.4 });
            }
        });
        for (let i = m.sp.length - 1; i >= 0; i--) { const s = m.sp[i]; s.l -= dt; s.y += s.vy * dt; if (s.l <= 0) { m.sp.splice(i, 1); continue; } ctx.fillStyle = rgba(s.c, clamp(s.l)); ctx.fillRect(s.x, s.y, 2.5, 2.5); }
        ctx.restore();
        ctx.fillStyle = '#020309'; ctx.fillRect(0, gy + 30, w, h);
    }
};

// ---- the eight bearers: backdrop, portrait, and element particles
const KIND = { luminent: 'mote', bulwark: 'hex', zephyr: 'streak', ember: 'ember', tide: 'bubble', volt: 'bolt', umbra: 'card', terra: 'rock' };
function spawn(kind, w, h, m, burst) {
    const r = Math.random, P = { k: kind, x: r() * w, y: r() * h, l: 1, a: r() * TAU };
    switch (kind) {
        case 'mote': P.y = h + 8; P.vx = (r() - 0.5) * 14; P.vy = -(20 + r() * 40); P.s = 1.5 + r() * 3; P.life = 4 + r() * 3; break;
        case 'hex': P.vx = (r() - 0.5) * 10; P.vy = -(8 + r() * 18); P.s = 8 + r() * 18; P.life = 5 + r() * 3; P.rv = (r() - 0.5) * 0.6; break;
        case 'streak': P.x = w + 40; P.vx = -(500 + r() * 800); P.vy = (r() - 0.5) * 30; P.s = 40 + r() * 140; P.life = 2; break;
        case 'ember': P.y = h + 8; P.vx = (r() - 0.5) * 26; P.vy = -(40 + r() * 90); P.s = 1.5 + r() * 3.2; P.life = 2.5 + r() * 2.5; break;
        case 'bubble': P.y = h + 12; P.vx = (r() - 0.5) * 12; P.vy = -(18 + r() * 40); P.s = 3 + r() * 11; P.life = 6 + r() * 4; break;
        case 'bolt': { const x0 = r() * w, pts = [[x0, 0]]; let x = x0, y = 0; while (y < h) { y += 30 + r() * 50; x += (r() - 0.5) * 90; pts.push([x, y]); } P.pts = pts; P.life = 0.18 + r() * 0.12; break; }
        case 'card': P.vx = (r() - 0.5) * 40; P.vy = -(10 + r() * 30); P.s = 12 + r() * 12; P.life = 6 + r() * 4; P.rv = (r() - 0.5) * 2.4; P.c = ['#e9d5ff', '#a78bfa', '#ffffff', '#7c3aed'][(r() * 4) | 0]; break;
        case 'rock': P.y = h + 20; P.vx = (r() - 0.5) * 12; P.vy = -(8 + r() * 24); P.s = 5 + r() * 16; P.life = 7 + r() * 4; P.rv = (r() - 0.5) * 1.2; P.pts = Array.from({ length: 6 }, (_, i) => [Math.cos(i / 6 * TAU) * (0.6 + r() * 0.5), Math.sin(i / 6 * TAU) * (0.6 + r() * 0.5)]); break;
    }
    P.max = P.life; return P;
}
const RATE = { mote: 9, hex: 3, streak: 14, ember: 22, bubble: 8, bolt: 1.6, card: 3.5, rock: 3 };
function bearerBack(ctx, w, h, id, col, t) {
    const dark = { luminent: ['#031a24', '#06121c'], bulwark: ['#0a1530', '#070c1a'], zephyr: ['#04201a', '#06120f'], ember: ['#2a0e04', '#12060a'], tide: ['#04202e', '#050f1a'], volt: ['#221d02', '#0c0a05'], umbra: ['#150b2b', '#07040f'], terra: ['#1c1814', '#0b0907'] }[id];
    sky(ctx, w, h, dark[0], dark[1]); glow(ctx, w * 0.4, h * 0.42, Math.max(w, h) * 0.55, col, 0.14 + 0.03 * Math.sin(t * 1.3));
}
function drawParticle(ctx, p, col) {
    const a = clamp(Math.min(p.l / 0.5, (p.max - p.l) / 0.6, 1));
    switch (p.k) {
        case 'mote': ctx.fillStyle = rgba(col, a * 0.85); ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.fill(); break;
        case 'hex': ctx.strokeStyle = rgba(col, a * 0.5); ctx.lineWidth = 1.5; ctx.beginPath(); for (let i = 0; i < 6; i++) { const q = p.a + i / 6 * TAU; ctx.lineTo(p.x + Math.cos(q) * p.s, p.y + Math.sin(q) * p.s); } ctx.closePath(); ctx.stroke(); break;
        case 'streak': { const g = ctx.createLinearGradient(p.x, p.y, p.x + p.s, p.y); g.addColorStop(0, rgba(col, a * 0.8)); g.addColorStop(1, rgba(col, 0)); ctx.strokeStyle = g; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.s, p.y); ctx.stroke(); break; }
        case 'ember': ctx.fillStyle = rgba(Math.random() < 0.3 ? '#fde047' : col, a * 0.9); ctx.fillRect(p.x, p.y, p.s, p.s); break;
        case 'bubble': ctx.strokeStyle = rgba('#e0f2fe', a * 0.55); ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, TAU); ctx.stroke(); ctx.fillStyle = rgba(col, a * 0.08); ctx.fill(); break;
        case 'bolt': ctx.strokeStyle = rgba('#fef9c3', clamp(p.l / p.max)); ctx.lineWidth = 2.5; ctx.shadowColor = col; ctx.shadowBlur = 14; ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); ctx.shadowBlur = 0; break;
        case 'card': ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = rgba(p.c, a * 0.75); ctx.fillRect(-p.s * 0.35, -p.s * 0.5, p.s * 0.7, p.s); ctx.strokeStyle = rgba('#000000', a * 0.4); ctx.strokeRect(-p.s * 0.35, -p.s * 0.5, p.s * 0.7, p.s); ctx.restore(); break;
        case 'rock': ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = rgba('#78716c', a * 0.8); ctx.beginPath(); p.pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * p.s, y * p.s) : ctx.moveTo(x * p.s, y * p.s))); ctx.closePath(); ctx.fill(); ctx.restore(); break;
    }
}
SC.bearer = {
    init(m) { m.ch = null; m.p = []; m.acc = 0; },
    draw(ctx, w, h, st, m, dt) {
        const id = st.ch || 'luminent', col = ACCENT[id], kind = KIND[id];
        if (m.ch !== id) { m.ch = id; m.p = []; for (let i = 0; i < 26; i++) { const p = spawn(kind, w, h, m); if (kind !== 'bolt' && kind !== 'streak') { p.y = Math.random() * h; p.l = p.life * Math.random(); } else p.l = 0; m.p.push(p); } }
        const t = st.t, e = easeOut(st.chT / 0.9), wide = w > h * 1.05;
        bearerBack(ctx, w, h, id, col, t);
        // the shard's word, huge and faint
        const word = { luminent: 'LIGHT', bulwark: 'GUARD', zephyr: 'WIND', ember: 'FIRE', tide: 'WATER', volt: 'LIGHTNING', umbra: 'SHADOW', terra: 'STONE' }[id];
        ctx.save(); ctx.translate(w * 0.5, h * 0.4); ctx.rotate(-0.12); ctx.font = FONT(Math.min(w * 0.3, h * 0.5)); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = rgba(col, 0.06 + (st.cue === 'story' ? 0.03 : 0)); ctx.fillText(word, 0, 0); ctx.restore();
        if (id === 'terra') { ctx.save(); ctx.translate(Math.sin(t * 40) * (st.chT < 0.8 ? 3 : 0), 0); ctx.restore(); }
        // particles
        m.acc += dt * RATE[kind]; while (m.acc > 1) { m.acc -= 1; m.p.push(spawn(kind, w, h, m)); }
        ctx.save(); if (kind === 'ember' || kind === 'mote' || kind === 'streak' || kind === 'bolt') ctx.globalCompositeOperation = 'lighter';
        for (let i = m.p.length - 1; i >= 0; i--) { const p = m.p[i]; p.l -= dt; if (p.l <= 0) { m.p.splice(i, 1); continue; } if (p.vx !== undefined) { p.x += p.vx * dt; p.y += p.vy * dt; } if (p.rv) p.a += p.rv * dt; if (kind === 'bubble') p.x += Math.sin(t * 2 + p.a) * 0.3; drawParticle(ctx, p, col); }
        ctx.restore();
        if (id === 'tide') { for (let k = 0; k < 3; k++) { ctx.fillStyle = rgba(col, 0.1 + k * 0.05); ctx.beginPath(); ctx.moveTo(0, h); for (let x = 0; x <= w; x += 12) ctx.lineTo(x, h * 0.9 + k * 10 + Math.sin(x * 0.012 + t * (1 + k * 0.4)) * 7); ctx.lineTo(w, h); ctx.fill(); } }
        if (id === 'ember') glow(ctx, w * 0.5, h, w * 0.7, '#f97316', 0.2 + 0.05 * Math.sin(t * 7));
        // portrait
        const S = Math.min(h * 0.62, w * (wide ? 0.42 : 0.82)), cx = wide ? w * 0.36 : w * 0.5, cy = h * 0.42 + (st.typing ? Math.sin(t * 17) * 2 : Math.sin(t * 1.8) * 3);
        glow(ctx, cx, cy, S * 0.75, col, 0.22);
        if (id === 'luminent') { ctx.save(); ctx.strokeStyle = rgba(col, 0.8); ctx.lineWidth = 4; ctx.shadowColor = col; ctx.shadowBlur = 18; ctx.beginPath(); ctx.ellipse(cx + S * 0.05, cy - S * 0.38, S * 0.2, S * 0.06, 0, 0, TAU); ctx.stroke(); ctx.restore(); }
        if (id === 'bulwark') { ctx.save(); ctx.strokeStyle = rgba(col, 0.55 + 0.2 * Math.sin(t * 3)); ctx.lineWidth = 3; ctx.beginPath(); for (let i = 0; i < 6; i++) { const q = i / 6 * TAU + t * 0.15; ctx.lineTo(cx + Math.cos(q) * S * 0.62, cy + Math.sin(q) * S * 0.62); } ctx.closePath(); ctx.stroke(); ctx.restore(); }
        const slide = (1 - e) * -w * 0.25, dim = st.cue === 'story' ? 0.92 : 1;
        portrait(ctx, id, cx + slide, cy, S * (1 + 0.012 * Math.sin(t * 2)), { alpha: e * dim });
        // name and title
        const tx = wide ? w * 0.57 : w * 0.06, ty = wide ? h * 0.3 : h * 0.1, ne = easeOut((st.chT - 0.25) / 0.8), maxW = w - tx - (wide ? 18 : w * 0.06);
        ctx.save(); ctx.globalAlpha = ne; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.translate((1 - ne) * 40, 0); ctx.letterSpacing = '4px';
        let nz = Math.min(w * (wide ? 0.085 : 0.15), 96); ctx.font = FONT(nz); const nw = ctx.measureText(id.toUpperCase()).width; if (nw > maxW) nz *= maxW / nw;
        ctx.font = FONT(nz); ctx.fillStyle = '#fff'; ctx.shadowColor = col; ctx.shadowBlur = 24; ctx.fillText(id.toUpperCase(), tx, ty); ctx.shadowBlur = 0;
        let sz = Math.min(w * (wide ? 0.026 : 0.055), 30); ctx.font = FONT(sz, 700); ctx.letterSpacing = '5px'; const tw = ctx.measureText(titleOf(id)).width; if (tw > maxW) { sz *= maxW / tw; ctx.font = FONT(sz, 700); }
        ctx.fillStyle = col; ctx.fillText(titleOf(id), tx + 3, ty + Math.min(w * 0.04, 34));
        ctx.restore();
    }
};
const TITLES = { luminent: 'BEARER OF LIGHT', bulwark: 'BEARER OF THE WARD', zephyr: 'BEARER OF THE GALE', ember: 'BEARER OF THE FLAME', tide: 'BEARER OF THE DEEP', volt: 'BEARER OF THE STORM', umbra: 'BEARER OF THE DUSK', terra: 'BEARER OF THE STONE' };
const titleOf = (id) => TITLES[id] || '';

SC.pull = {
    init(m) { m.st = mkStars(110, 41); },
    draw(ctx, w, h, st, m) {
        const { t, ct, cue } = st, S = Math.min(h * 0.5, w * 0.4), y = h * 0.45;
        sky(ctx, w, h, '#05060f', '#0d1230'); stars(ctx, w, h, t, m.st, 0.8);
        let dl = w * 0.17, dr = w * 0.83, th = cue === 'far' ? 0.1 : 1;
        if (cue === 'thread') { const k = ease(ct / 3.5); dl = w * (0.17 + 0.15 * k); dr = w * (0.83 - 0.15 * k); }
        if (cue === 'clash') { const k = ease(ct / 0.25); dl = w * (0.32 + (0.5 - 0.1 - 0.32) * k); dr = w * (0.68 + (0.5 + 0.1 - 0.68) * k); if (ct < 0.35) { dl -= 0; } else { const r = ease((ct - 0.35) / 0.5); dl -= r * w * 0.06; dr += r * w * 0.06; } }
        const shake = cue === 'clash' && ct < 0.6 ? (0.6 - ct) * 16 : 0; ctx.save(); ctx.translate(Math.sin(t * 90) * shake, Math.cos(t * 70) * shake);
        const aL = cue === 'far' ? 0.55 : 1;
        portrait(ctx, 'luminent', dl, y, S, { alpha: aL }); portrait(ctx, 'umbra', dr, y, S, { flip: true, alpha: aL });
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        if (cue !== 'clash' || ct < 0.4) for (let k = 0; k < 6; k++) {
            const wob = Math.sin(t * 2.2 + k * 1.3) * h * 0.14 * (cue === 'thread' ? 1 : 0.4), col = k % 3 === 0 ? '#22d3ee' : k % 3 === 1 ? '#a78bfa' : '#ffffff';
            ctx.strokeStyle = rgba(col, 0.5 * th); ctx.lineWidth = 1.5 + (k % 2) * 1.5; ctx.beginPath(); ctx.moveTo(dl + S * 0.2, y + (k - 2.5) * 6); ctx.bezierCurveTo(dl + (dr - dl) * 0.33, y + wob, dl + (dr - dl) * 0.66, y - wob, dr - S * 0.2, y + (k - 2.5) * 6); ctx.stroke();
        }
        if (cue === 'clash') {
            for (let r = 0; r < 4; r++) { const a = ct - r * 0.18; if (a > 0) { const k = clamp(a / 1.6); ctx.strokeStyle = rgba(r % 2 ? '#a78bfa' : '#22d3ee', 0.85 * (1 - k)); ctx.lineWidth = 5 * (1 - k) + 1; ctx.beginPath(); ctx.arc(w / 2, y, 30 + k * Math.max(w, h) * 0.6, 0, TAU); ctx.stroke(); } }
            if (ct > 0.3) ORDER.forEach((id, i) => { const a = (i / 8) * TAU + t * 0.1, k = ease((ct - 0.3) / 3), L = Math.min(w, h) * 0.5 * k; const g = ctx.createLinearGradient(w / 2, y, w / 2 + Math.cos(a) * L, y + Math.sin(a) * L); g.addColorStop(0, rgba(ACCENT[id], 0.7 * (1 - k * 0.6))); g.addColorStop(1, rgba(ACCENT[id], 0)); ctx.strokeStyle = g; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(w / 2, y); ctx.lineTo(w / 2 + Math.cos(a) * L, y + Math.sin(a) * L); ctx.stroke(); });
            glow(ctx, w / 2, y, S * 0.9, '#ffffff', 0.18 * clamp(1 - ct / 2));
        }
        ctx.restore(); ctx.restore();
        if (cue === 'clash' && ct < 0.3) { ctx.fillStyle = `rgba(255,255,255,${1 - ct / 0.3})`; ctx.fillRect(0, 0, w, h); }
    }
};

SC.arena = {
    init(m) { m.st = mkStars(120, 51); const r = rng(61); m.crowd = Array.from({ length: 110 }, (_, i) => ({ x: r(), row: i % 3, c: ORDER[(r() * 8) | 0], ph: r() * TAU })); },
    draw(ctx, w, h, st, m) {
        const { t, ct, cue } = st; sky(ctx, w, h, '#02040c', '#0a1228'); stars(ctx, w, h, t, m.st, 0.7);
        const pw = Math.min(w * 0.64, 660), cx = w / 2, py0 = h * 0.64, rise = cue === 'rise' ? easeOut(ct / 3.2) : 1, py = py0 + (1 - rise) * h * 0.5;
        const lights = cue === 'rise' ? clamp((ct - 2.4) / 1.2) : 1;
        // spotlights
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        if (lights > 0) for (let i = 0; i < 3; i++) { const sx = w * (0.15 + 0.35 * i), tx = cx + Math.sin(t * 0.8 + i * 2) * pw * 0.35; const g = ctx.createLinearGradient(sx, 0, tx, py); g.addColorStop(0, `rgba(190,230,255,${0.2 * lights})`); g.addColorStop(1, 'rgba(190,230,255,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx - 6, 0); ctx.lineTo(sx + 6, 0); ctx.lineTo(tx + 90, py); ctx.lineTo(tx - 90, py); ctx.fill(); }
        ctx.restore();
        // blast zone
        ctx.strokeStyle = 'rgba(244,114,182,.18)'; ctx.setLineDash([10, 12]); ctx.lineWidth = 2; ctx.strokeRect(w * 0.06, h * 0.08, w * 0.88, h * 0.78); ctx.setLineDash([]);
        // the Veil: walls that breathe
        const veilOn = cue === 'veil'; let wa = 0.05, label = '';
        if (veilOn) { const c = ct % 6; if (c < 3.6) { wa = 0.05 + 0.03 * Math.sin(t * 5); label = 'UNSEEN  ·  15 s'; } else { const bl = c < 4.2 ? (Math.sin(t * 30) > 0 ? 0.5 : 0.15) : 0.85; wa = bl; label = 'SOLID  ·  5 s'; } }
        for (const sx of [cx - pw / 2 - 24, cx + pw / 2 + 24]) { const g = ctx.createLinearGradient(sx - 14, 0, sx + 14, 0); g.addColorStop(0, 'rgba(34,211,238,0)'); g.addColorStop(0.5, `rgba(125,240,255,${wa})`); g.addColorStop(1, 'rgba(34,211,238,0)'); ctx.fillStyle = g; ctx.fillRect(sx - 14, h * 0.14, 28, py - h * 0.14 + 40); }
        if (veilOn) { ctx.font = FONT(Math.min(w * 0.05, 38), 700); ctx.fillStyle = rgba('#7df0ff', 0.9); ctx.textAlign = 'center'; ctx.letterSpacing = '6px'; ctx.fillText('THE VEIL', cx, h * 0.14); ctx.font = FONT(Math.min(w * 0.032, 24), 700); ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.fillText(label, cx, h * 0.14 + 28); }
        // platform
        const ph = 26;
        ctx.fillStyle = '#10182c'; ctx.beginPath(); ctx.moveTo(cx - pw / 2, py); ctx.lineTo(cx + pw / 2, py); ctx.lineTo(cx + pw * 0.3, py + ph * 3.2); ctx.lineTo(cx - pw * 0.3, py + ph * 3.2); ctx.fill();
        ctx.fillStyle = '#1b2742'; ctx.fillRect(cx - pw / 2, py, pw, ph);
        ctx.fillStyle = '#22d3ee'; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 16; ctx.fillRect(cx - pw / 2, py - 2, pw, 4); ctx.shadowBlur = 0;
        for (const [dx, dy, ww] of [[-0.3, -92, 0.16], [0.3, -92, 0.16], [0, -176, 0.2]]) { const px = cx + dx * pw - ww * pw / 2, qy = py + dy * (rise); ctx.fillStyle = '#1b2742'; ctx.fillRect(px, qy, ww * pw, 12); ctx.fillStyle = '#22d3ee'; ctx.fillRect(px, qy - 1.5, ww * pw, 3); }
        // the two fighters stand off
        const fs = Math.min(100, w * 0.2), bob = Math.sin(t * 2) * 2;
        if (rise > 0.9) { portrait(ctx, 'luminent', cx - pw * 0.2, py - fs * 0.5 + bob, fs); portrait(ctx, 'umbra', cx + pw * 0.2, py - fs * 0.5 - bob, fs, { flip: true }); }
        // dust when it rises
        if (cue === 'rise' && ct < 3.2) { ctx.fillStyle = 'rgba(180,200,230,.25)'; for (let i = 0; i < 12; i++) { const k = (ct * 0.6 + i / 12) % 1; ctx.fillRect(cx - pw / 2 + (i / 12) * pw, py + 20 - k * 70, 3, 3); } }
        // the crowd of little lights
        for (const c of m.crowd) { const row = c.row; const y = h * (0.87 + row * 0.045), x = c.x * w, a = 0.35 + 0.5 * Math.sin(t * 2 + c.ph) ** 2; ctx.fillStyle = rgba(ACCENT[c.c], a * (0.7 + lights * 0.3)); ctx.beginPath(); ctx.arc(x, y + Math.sin(t * 3 + c.ph) * 1.5, 3 - row * 0.5, 0, TAU); ctx.fill(); }
        // rise flash
        if (cue === 'rise' && ct > 2.4 && ct < 2.8) { ctx.fillStyle = `rgba(255,255,255,${0.25 * (1 - (ct - 2.4) / 0.4)})`; ctx.fillRect(0, 0, w, h); }
    }
};

SC.overdrive = {
    init(m) { m.st = mkStars(90, 71); m.tr = []; },
    draw(ctx, w, h, st, m) {
        const { t, ct, cue } = st, L = 4.4, lt = ct % L, fy = h * 0.66, fs = Math.min(92, w * 0.19), id = 'luminent';
        sky(ctx, w, h, '#03050f', '#0a1126'); stars(ctx, w, h, t, m.st, 0.6);
        glow(ctx, w * 0.5, fy, w * 0.6, '#22d3ee', 0.07);
        ctx.fillStyle = '#16213a'; ctx.fillRect(w * 0.06, fy, w * 0.88, 10); ctx.fillStyle = '#22d3ee'; ctx.shadowColor = '#22d3ee'; ctx.shadowBlur = 12; ctx.fillRect(w * 0.06, fy - 2, w * 0.88, 3); ctx.shadowBlur = 0;
        const rainbow = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#38bdf8', '#a78bfa'];
        const rings = (x, y, k) => { for (let i = 0; i < 6; i++) { const a = clamp((k - i * 0.05) / 0.8); if (a > 0 && a < 1) { ctx.strokeStyle = rgba(rainbow[i], 1 - a); ctx.lineWidth = 4 * (1 - a) + 1; ctx.beginPath(); ctx.arc(x, y, 14 + a * 110, 0, TAU); ctx.stroke(); } } };
        const ribbon = (x0, y0, x1, y1, k) => { const k2 = easeOut(k); ctx.save(); ctx.globalCompositeOperation = 'lighter'; const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${0.9 * (1 - clamp((k - 0.5) / 1.2))})`); ctx.strokeStyle = g; ctx.lineWidth = 9; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x0 + (x1 - x0) * k2, y0 + (y1 - y0) * k2); ctx.stroke(); ctx.restore(); };
        const iframes = (x, y, k) => { if (k > 0 && k < 0.2) { ctx.strokeStyle = rgba('#a5f3fc', 0.6 + 0.3 * Math.sin(t * 40)); ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y - fs * 0.5, fs * 0.6, 0, TAU); ctx.stroke(); } };
        const flash = (k) => { if (k >= 0 && k < 0.12) { ctx.fillStyle = `rgba(255,255,255,${0.55 * (1 - k / 0.12)})`; ctx.fillRect(0, 0, w, h); } };
        const ghost = (x, y, a) => portrait(ctx, id, x, y - fs * 0.5, fs, { alpha: a });
        const x0 = w * 0.18; let label = '', sub = 'grab  →  dash  →  attack';
        if (cue === 'side') {
            label = 'OVERDRIVE · SIDES';
            if (lt < 0.5) ghost(x0, fy, 1);
            else if (lt < 1.0) { const k = ease((lt - 0.5) / 0.5), x = x0 + (w * 0.4 - x0) * k; for (let i = 1; i < 5; i++) ghost(x - i * 16, fy, 0.18 * (1 - i / 5)); ghost(x, fy, 1); ctx.strokeStyle = rgba('#ef4444', 0.8); ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x + fs * 0.35, fy - fs * 0.5, fs * 0.38, -1, 1); ctx.stroke(); }
            else { const a = lt - 1.0, xa = w * 0.4, xb = w * 0.7, xe = xb + (w * 0.12) * easeOut(a / 1.4); if (a < 0.12) rings(xa, fy - fs * 0.5, a); rings(xa, fy - fs * 0.5, a); ribbon(xa, fy - fs * 0.5, xb, fy - fs * 0.5, clamp(a / 0.25)); if (a > 0.06 && lt < L - 0.5) { ghost(xe, fy, 1); iframes(xe, fy, a - 0.06); } else if (a <= 0.06) ghost(xa, fy, 0.3); flash(a); }
        } else if (cue === 'down') {
            label = 'OVERDRIVE · DOWN';
            const hy = fy - h * 0.3, xs = w * 0.3;
            if (lt < 0.45) ghost(xs, hy, 1);
            else if (lt < 1.0) { const k = ease((lt - 0.45) / 0.55), x = xs + w * 0.1 * k, y = hy + h * 0.1 * k; for (let i = 1; i < 5; i++) ghost(x - i * 14, y - i * 6, 0.18 * (1 - i / 5)); ghost(x, y, 1); }
            else { const a = lt - 1.0, xa = xs + w * 0.1, ya = hy + h * 0.1, xb = w * 0.62; rings(xa, ya - fs * 0.5, a); ribbon(xa, ya - fs * 0.5, xb, fy - fs * 0.5, clamp(a / 0.2)); if (a > 0.06 && lt < L - 0.4) { const land = a - 0.06; const sq = land < 0.5 ? 1 - 0.28 * (1 - land / 0.5) : 1; ghost(xb, fy, 1); iframes(xb, fy, land); if (land < 1.6) { for (let i = 0; i < 7; i++) { const dx = (i - 3) * 38 * easeOut(land / 0.5), dy = Math.sin(i * 2.1) * 4; ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - clamp(land / 1.4))})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(xb + dx, fy); ctx.lineTo(xb + dx + (i % 2 ? 9 : -9), fy + 10 + dy); ctx.stroke(); } ctx.strokeStyle = `rgba(250,204,21,${0.7 * (1 - clamp(land / 0.9))})`; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(xb, fy, 14 + land * 220, 5 + land * 24, 0, 0, TAU); ctx.stroke(); } } flash(a); }
        } else {
            label = 'OVERDRIVE · UP';
            sub = 'grab  →  dash  →  attack, aimed upward';
            const xs = w * 0.24;
            if (lt < 0.5) ghost(xs, fy, 1);
            else if (lt < 1.0) { const k = ease((lt - 0.5) / 0.5), x = xs + (w * 0.15) * k; for (let i = 1; i < 5; i++) ghost(x - i * 16, fy, 0.18 * (1 - i / 5)); ghost(x, fy, 1); }
            else {
                const a = lt - 1.0, xa = xs + w * 0.15, xb = w * 0.46; rings(xa, fy - fs * 0.5, a); ribbon(xa, fy - fs * 0.5, xb, fy - fs * 0.5, clamp(a / 0.2)); flash(a);
                const peakY = fy - h * 0.34;
                if (a < 0.07) ghost(xa, fy, 0.3);
                else if (a < 0.77) { const u = (a - 0.07) / 0.7, y = fy - (peakY * 0 + (fy - peakY)) * (1 - Math.pow(1 - u, 2)), x = xb + (w * 0.12) * u; ghost(x, y, 1); iframes(x, y, a - 0.07); }
                else if (a < 0.98) { const u = (a - 0.77) / 0.21, x0s = xb + w * 0.12, y = peakY + (fy - peakY) * u * u; const g = ctx.createLinearGradient(x0s, y, x0s, y - 150); g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.strokeStyle = g; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(x0s, y); ctx.lineTo(x0s, y - 150); ctx.stroke(); portrait(ctx, id, x0s, y - fs * 0.5, fs, { rot: 0.2 }); }
                else {
                    const land = a - 0.98, x0s = xb + w * 0.12;
                    if (land < 0.12) { ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - land / 0.12)})`; ctx.fillRect(0, 0, w, h); }
                    ctx.strokeStyle = `rgba(250,204,21,${0.9 * (1 - clamp(land / 0.8))})`; ctx.lineWidth = 6 * (1 - clamp(land / 0.8)) + 1; ctx.beginPath(); ctx.ellipse(x0s, fy, 20 + land * 260, 6 + land * 30, 0, 0, TAU); ctx.stroke();
                    ctx.strokeStyle = `rgba(255,255,255,${0.7 * (1 - clamp(land / 0.6))})`; ctx.beginPath(); ctx.ellipse(x0s, fy, 10 + land * 170, 4 + land * 18, 0, 0, TAU); ctx.stroke();
                    if (land < 0.5) portrait(ctx, id, x0s, fy - fs * 0.5 * 0.7, fs, { sy: 0.7 });
                    else if (land < 1.2) { const u = (land - 0.5) / 0.7, bx = x0s - fs * u, by = fy - Math.sin(u * Math.PI) * fs, rot = -TAU * ease(u); portrait(ctx, id, bx, by - fs * 0.5, fs, { rot }); }
                    else portrait(ctx, id, x0s - fs, fy - fs * 0.5, fs, { alpha: clamp((L - 0.4 - lt) / 0.4) });
                }
            }
        }
        ctx.textAlign = 'left'; ctx.font = FONT(Math.min(w * 0.07, 54)); ctx.fillStyle = '#fff'; ctx.shadowColor = '#f472b6'; ctx.shadowBlur = 20; ctx.letterSpacing = '5px'; ctx.fillText(label, w * 0.06, h * 0.14); ctx.shadowBlur = 0;
        ctx.font = FONT(Math.min(w * 0.03, 22), 700); ctx.fillStyle = '#7dd3fc'; ctx.letterSpacing = '4px'; ctx.fillText(sub.toUpperCase(), w * 0.06 + 3, h * 0.14 + 30);
    }
};

// ---- choose your shard
export function chooseLayout(w, h) {
    const narrow = w < 640, out = [];
    ORDER.forEach((id, i) => {
        if (narrow) { const col = i % 4, row = (i / 4) | 0; out.push({ id, x: w * (0.14 + col * 0.24), y: h * (0.47 + row * 0.14), r: 18 }); }
        else out.push({ id, x: w * (0.1 + 0.8 * i / 7), y: h * (0.64 - Math.sin((i / 7) * Math.PI) * 0.07), r: 22 });
    });
    return out;
}
SC.choose = {
    init(m) { m.st = mkStars(150, 81); },
    draw(ctx, w, h, st, m) {
        const { t, ct } = st; sky(ctx, w, h, '#02030a', '#0a1030'); stars(ctx, w, h, t, m.st, 1, t); const L = chooseLayout(w, h), narrow = w < 640;
        const selId = st.picked || ORDER[st.sel || 0];
        // the selected bearer looks on, above the shards
        const ps = Math.min(h * 0.3, w * 0.5), py = narrow ? h * 0.17 : h * 0.2;
        glow(ctx, w / 2, py, ps, ACCENT[selId], 0.2); portrait(ctx, selId, w / 2, py + Math.sin(t * 1.6) * 3, ps, { alpha: 0.95 });
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        L.forEach((s, i) => {
            const on = s.id === selId, col = ACCENT[s.id], by = Math.sin(t * 1.6 + i) * 4, r = s.r * (on ? 1.5 : 1) * (st.picked && !on ? 0.5 : 1);
            if (st.picked && !on) { ctx.globalAlpha = 0.3; }
            glow(ctx, s.x, s.y + by, r * 3.2, col, on ? 0.7 : 0.35);
            ctx.save(); ctx.translate(s.x, s.y + by); ctx.rotate(Math.PI / 4 + (on ? t : 0)); ctx.fillStyle = rgba(col, 0.95); ctx.fillRect(-r * 0.5, -r * 0.5, r, r); ctx.fillStyle = '#fff'; ctx.fillRect(-r * 0.2, -r * 0.2, r * 0.4, r * 0.4); ctx.restore();
            ctx.globalAlpha = 1;
            if (on) { ctx.strokeStyle = rgba(col, 0.9); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y + by, r * 1.9 + Math.sin(t * 5) * 2, 0, TAU); ctx.stroke(); }
        });
        ctx.restore();
        if (st.picked) { const k = clamp(st.pickT / 1.2); ctx.fillStyle = `rgba(255,255,255,${0.7 * (1 - k)})`; ctx.fillRect(0, 0, w, h); }
        ctx.textAlign = 'center'; ctx.font = FONT(Math.min(w * 0.06, 40), 700); ctx.fillStyle = '#fff'; ctx.shadowColor = ACCENT[selId]; ctx.shadowBlur = 16; ctx.letterSpacing = '5px';
        ctx.fillText(selId.toUpperCase(), w / 2, narrow ? h * 0.36 : h * 0.43); ctx.shadowBlur = 0;
        if (!st.picked) { ctx.font = FONT(Math.min(w * 0.032, 20), 700); ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.letterSpacing = '3px'; ctx.fillText(narrow ? 'TAP A SHARD · TAP AGAIN TO CHOOSE' : '← → TO LOOK  ·  ENTER TO CHOOSE', w / 2, narrow ? h * 0.36 + 26 : h * 0.43 + 28); }
    }
};

SC.title = {
    init(m) { m.st = mkStars(160, 91); },
    draw(ctx, w, h, st, m) {
        const { t, ct } = st; sky(ctx, w, h, '#02030a', '#0b1232'); stars(ctx, w, h, t, m.st, 1, t * 2);
        const cx = w / 2, cy = h * 0.42, conv = ease(ct / 2.2);
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ORDER.forEach((id, i) => { const a = (i / 8) * TAU + (1 - conv) * 5, d = (1 - conv) * Math.max(w, h) * 0.55 + 10; const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d * 0.7, fo = clamp(1 - (ct - 2.2) / 0.35); if (fo <= 0) return; glow(ctx, x, y, 30, ACCENT[id], 0.85 * fo); ctx.fillStyle = `rgba(255,255,255,${fo})`; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill(); });
        ctx.restore();
        if (ct > 2.2) {
            const k = ct - 2.2; if (k < 0.5) { ctx.fillStyle = `rgba(255,255,255,${0.8 * (1 - k / 0.5)})`; ctx.fillRect(0, 0, w, h); }
            let size = Math.min(w * 0.11, 110); const parts = [['C', '#ef4444', 1.45], ['ool', '#38bdf8', 1], [' ', 0, 1], ['B', '#ef4444', 1.45], ['attle', '#38bdf8', 1], [' ', 0, 1], ['G', '#ef4444', 1.45], ['ame', '#38bdf8', 1]];
            ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left'; ctx.letterSpacing = '3px';
            const chars = []; for (const [s, c, sc] of parts) for (const ch of s) chars.push([ch, c, sc]);
            let total = 0, widths = [];
            for (let pass = 0; pass < 2; pass++) { total = 0; widths = chars.map(([ch, , sc]) => { ctx.font = FONT(size * sc); const wd = ctx.measureText(ch).width + 3; total += wd; return wd; }); if (total > w * 0.92) size *= (w * 0.92) / total; else break; }
            let x = cx - total / 2; chars.forEach(([ch, c, sc], i) => { const a = easeOut((k - i * 0.05) / 0.5); if (c && a > 0) { ctx.save(); ctx.globalAlpha = a; ctx.font = FONT(size * sc); ctx.fillStyle = c; ctx.shadowColor = c; ctx.shadowBlur = 24; ctx.translate(x + widths[i] / 2, cy + size * 0.4); ctx.scale(1 + (1 - a) * 0.8, 1 + (1 - a) * 0.8); ctx.fillText(ch, -widths[i] / 2, 0); ctx.restore(); } x += widths[i]; });
            ctx.shadowBlur = 0; ctx.letterSpacing = '8px'; ctx.font = FONT(Math.min(w * 0.03, 22), 700); ctx.textAlign = 'center'; ctx.fillStyle = rgba('#7dd3fc', clamp((k - 1.5) / 0.8) * 0.9); ctx.fillText('ARENA FIGHTER', cx, cy + size * 0.95);
        }
    }
};

export const SCENES = SC;

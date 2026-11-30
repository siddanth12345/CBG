// Performance overlay for playtests: F3, or tap the top-right corner 4 times quickly. Shows fps and where the frame time goes (physics / HUD / drawing), the quality step and draw load.
import { S, fighters } from './gameCore.js';
let el = null, on = false, acc = { n: 0, t: 0, sim: 0, hud: 0, view: 0, worst: 0 }, shown = 0, taps = [], last = '';
export const perf = { sim: 0, hud: 0, view: 0 };
function build() {
    el = document.createElement('div');
    el.style.cssText = 'position:fixed;left:8px;top:8px;z-index:99;background:rgba(0,0,0,.72);color:#a7f3d0;font:600 12px/1.35 ui-monospace,Menlo,monospace;padding:6px 9px;border-radius:8px;white-space:pre;display:none;pointer-events:auto';
    el.addEventListener('click', () => { try { navigator.clipboard.writeText(last); } catch (e) { /* ignore */ } });
    document.body.appendChild(el);
}
export function toggle(v) { if (!el) build(); on = v === undefined ? !on : v; el.style.display = on ? 'block' : 'none'; }
export function initPerf() {
    window.addEventListener('keydown', (e) => { if (e.key === 'F3') { e.preventDefault(); toggle(); } });
    window.addEventListener('pointerdown', (e) => {
        if (e.clientX < innerWidth - 90 || e.clientY > 90) return; const n = performance.now(); taps = taps.filter(t => n - t < 1500); taps.push(n); if (taps.length >= 4) { taps = []; toggle(); }
    }, { passive: true });
    try { if (/[?&]perf\b/.test(location.search)) toggle(true); } catch (e) { /* ignore */ }
}
/** called once per frame with the frame's timings (ms) */
export function perfFrame(dtMs, view) {
    if (!on) return;
    acc.n++; acc.t += dtMs; acc.sim += perf.sim; acc.hud += perf.hud; acc.view += perf.view; acc.worst = Math.max(acc.worst, dtMs);
    const now = performance.now(); if (now - shown < 500) return; shown = now;
    const n = acc.n || 1, ri = view && view.renderer && view.renderer.info;
    last = `${Math.round(1000 / (acc.t / n))} fps   frame ${(acc.t / n).toFixed(1)} ms (worst ${acc.worst.toFixed(0)})\nphysics ${(acc.sim / n).toFixed(1)}  hud ${(acc.hud / n).toFixed(1)}  draw ${(acc.view / n).toFixed(1)} ms\nquality step ${view ? view.q : '?'}  pixel ratio ${view ? view.pr : '?'}  gfx ${(() => { try { return localStorage.getItem('cbg.gfx') || 'auto'; } catch (e) { return '?'; } })()}\ncalls ${ri ? ri.render.calls : '?'}  tris ${ri ? ri.render.triangles : '?'}  geos ${ri ? ri.memory.geometries : '?'}\n${S.gameState} ${S.map || ''}${S.race ? ' race' : ''}  fighters ${fighters.filter(f => f.active).length}   (tap to copy)`;
    el.textContent = last; acc = { n: 0, t: 0, sim: 0, hud: 0, view: 0, worst: 0 };
}

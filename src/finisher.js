// Finisher UI: the meter under the screen, and the cinematic overlay (dark bars, red x-ray veins, the typed line) while a finisher starts.
import { S, viewerFighter, p1 } from './gameCore.js';

const css = `
#finHud{position:fixed;left:50%;bottom:calc(10px + env(safe-area-inset-bottom));transform:translateX(-50%);width:min(260px,52vw);z-index:40;pointer-events:none;font:700 11px system-ui,sans-serif;color:#fde68a;text-align:center;letter-spacing:.12em;text-shadow:0 1px 3px #000}
#finHud .bar{height:8px;border:1px solid #fbbf24aa;background:#0008;border-radius:5px;overflow:hidden;margin-top:3px}
#finHud .bar i{display:block;height:100%;width:0;background:linear-gradient(90deg,#f59e0b,#fde047)}
#finHud.rdy .bar i{animation:finp .7s infinite alternate;background:linear-gradient(90deg,#ef4444,#fde047)}
#finHud.rdy{color:#fff}
@keyframes finp{from{filter:brightness(1)}to{filter:brightness(1.8)}}
#finCine{position:fixed;inset:0;z-index:60;pointer-events:none;display:none;opacity:0;transition:opacity .35s}
#finCine.on{display:block;opacity:1}
#finCine .bar{position:absolute;left:0;right:0;height:13%;background:#000}
#finCine .t{top:0}#finCine .b{bottom:0}
#finCine .vg{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 46%,transparent 28%,#000b 100%)}
#finCine svg{position:absolute;inset:0;width:100%;height:100%;opacity:.55;mix-blend-mode:screen}
#finCine .tx{position:absolute;left:6%;right:6%;bottom:17%;text-align:center;font:800 clamp(18px,4.4vw,40px)/1.15 system-ui,sans-serif;color:#fff;text-shadow:0 0 14px var(--c),0 2px 0 #000;letter-spacing:.02em}
#finCine .nm{position:absolute;left:0;right:0;top:16%;text-align:center;font:700 12px system-ui,sans-serif;letter-spacing:.3em;color:var(--c);text-transform:uppercase}
`;
function veins() {
    let d = '';
    const R = (a, b) => a + Math.random() * (b - a);
    for (let i = 0; i < 26; i++) {
        const ang = R(0, Math.PI * 2), r0 = R(0.62, 0.8);
        let x = 50 + Math.cos(ang) * r0 * 70, y = 50 + Math.sin(ang) * r0 * 62, p = `M${x.toFixed(1)} ${y.toFixed(1)}`;
        for (let k = 0; k < 5; k++) { x += Math.cos(ang + R(-0.6, 0.6)) * R(2, 6) * -1; y += Math.sin(ang + R(-0.6, 0.6)) * R(2, 6) * -1; p += ` L${x.toFixed(1)} ${y.toFixed(1)}`; }
        d += `<path d="${p}" stroke="#ef4444" stroke-width="${R(0.15, 0.5).toFixed(2)}" fill="none" stroke-linecap="round"/>`;
    }
    return `<svg viewBox="0 0 100 100" preserveAspectRatio="none">${d}</svg>`;
}
let hud, cine, typing = 0;
function mount() {
    if (hud) return;
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    hud = document.createElement('div'); hud.id = 'finHud'; hud.innerHTML = '<span class="l">FINISHER</span><div class="bar"><i></i></div>'; document.body.appendChild(hud);
    cine = document.createElement('div'); cine.id = 'finCine'; cine.innerHTML = '<div class="vg"></div><div class="bar t"></div><div class="bar b"></div><div class="nm"></div><div class="tx"></div>'; document.body.appendChild(cine);
}
export function initFinisher() {
    mount();
    window.addEventListener('cbg-fin', (e) => {
        const d = e.detail || {};
        if (d.type === 'start') {
            cine.style.setProperty('--c', d.col || '#fde047');
            cine.querySelector('svg')?.remove(); cine.insertAdjacentHTML('afterbegin', veins());
            cine.querySelector('.nm').textContent = d.who || '';
            const tx = cine.querySelector('.tx'); tx.textContent = ''; cine.classList.add('on');
            clearInterval(typing); let i = 0; const line = d.line || '';
            typing = setInterval(() => { tx.textContent = line.slice(0, ++i); if (i >= line.length) clearInterval(typing); }, 38);
            setTimeout(() => cine.classList.remove('on'), 1900);                  // the cinematic is over when the speaking is
        } else { clearInterval(typing); cine.classList.remove('on'); }
    });
    const loop = () => {
        const f = viewerFighter() || p1, show = f && S.gameState === 'playing' && !S.demo && !S.race && !S.intro && !S.fin;
        hud.style.display = show ? 'block' : 'none';
        if (show) { const v = Math.min(100, f.fin || 0); hud.querySelector('i').style.width = v + '%'; hud.classList.toggle('rdy', v >= 100); hud.querySelector('.l').textContent = v >= 100 ? 'FINISHER READY: NEUTRAL MELEE' : 'FINISHER'; }
        requestAnimationFrame(loop);
    };
    loop();
}

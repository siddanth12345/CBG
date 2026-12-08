// The final-blow "air rings": three big 3D rings stacked one behind another between the attacker and the point of contact, hole facing the contact point
// (so side-on they read as a line, in perspective they are rings). They stretch slowly into long air bands and cycle orange -> yellow -> red -> blue during the impact frame.
// They live on their own transparent canvas above the black-and-white game canvas, so they keep their colours and only people watching the impact frame see them.
import * as THREE from 'three';
import { S, fighters, viewerFighter } from '../gameCore.js';
import { getNoImpact } from '../gfx.js';

const COLS = ['#fb923c', '#fde047', '#ef4444', '#3b82f6'].map(c => new THREE.Color(c));
const AX = new THREE.Vector3(0, 0, 1);

export class ImpactRings {
    constructor() {
        this.ready = false; this.on = false;
        this.tmp = new THREE.Color(); this.a = new THREE.Vector3(); this.d = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.q = new THREE.Quaternion();
    }
    #init(mainRenderer) {
        const c = document.createElement('canvas');
        c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:29;pointer-events:none;display:none;';
        document.body.appendChild(c);
        this.canvas = c;
        this.renderer = new THREE.WebGLRenderer({ canvas: c, alpha: true, antialias: true });
        this.renderer.setClearColor(0x000000, 0);
        this.scene = new THREE.Scene();
        this.rings = [];
        const geo = new THREE.TorusGeometry(1, 0.15, 16, 72);                       // unit ring: radius 1, fat tube (15 %), scaled per use
        for (let i = 0; i < 3; i++) {
            const mat = new THREE.MeshBasicMaterial({ color: COLS[0], transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
            const m = new THREE.Mesh(geo, mat); m.visible = false; m.renderOrder = 10 + i; this.scene.add(m); this.rings.push(m);
        }
        const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0.5, 0, 0, -0.5, 0.5, 0, -0.5, -0.5, 0]), 3));   // a sharp needle: point at +x, base at -x
        this.sparks = []; for (let i = 0; i < 44; i++) { const m = new THREE.Mesh(tri, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 12; this.scene.add(m); this.sparks.push({ m, a: 0, v: 0, L: 0, w: 0, d: 0 }); }
        this._sparkOn = false;
        this.trail = []; this.tGeo = new THREE.TorusGeometry(1, 0.05, 6, 32); this.tPool = [];
        this.rr = [0, 1].map(i => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: COLS[0], transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 20 + i; this.scene.add(m); return m; });
        this.pts = []; this.rt0 = -1; this.lastRush = 0;
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(48 * 2 * 3), 3)); g.setIndex(Array.from({ length: 47 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat());
        this.ribbon = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, side: THREE.DoubleSide })); this.ribbon.renderOrder = 18; this.ribbon.frustumCulled = false; this.ribbon.visible = false; this.scene.add(this.ribbon);
        this.ready = true;
    }
    #flash() {                                           // the rush's impact frame (only its owner): 0.1 s of white, then 0.5 s of the final-blow look (stark inverted black and white), then back to colour
        try {
            let d = document.getElementById('rushFlash');
            if (!d) { d = document.createElement('div'); d.id = 'rushFlash'; d.style.cssText = 'position:fixed;inset:0;z-index:30;pointer-events:none;opacity:0;background:#fff'; document.body.appendChild(d); }
            d.animate([{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 110 });
            this.fx0 = performance.now(); window.__rushFx = true;
        } catch (e) { /* no animation support */ }
    }
    #fxFilter(now) {
        if (!this.fx0) return;
        const e = (now - this.fx0) / 1000, cv = this.gameCv || (this.gameCv = document.querySelector('canvas'));
        if (!cv) return;
        if (e < 0.1) return;
        if (e >= 0.6) { cv.style.filter = ''; window.__rushFx = false; this.fx0 = 0; return; }
        const k = (e - 0.1) / 0.5;
        cv.style.filter = k < 0.12 ? 'grayscale(1) contrast(5) invert(1)' : 'grayscale(1) contrast(' + (4.2 - 1.4 * k).toFixed(2) + ') brightness(0.9)' + (k > 0.85 ? '' : '');
    }
    /** grab-dash rush (only its owner sees it): two rainbow air rings back to back where the teleport happened, and a white line (curved on the up-leap) behind the rushing fighter */
    #rush(models, now) {
        const f = viewerFighter(), m = f && models.find(q => q.f === f);
        const live = !!(m && (f.rushT > 0 || f._rush || f._swing && f.rushK > 0 && this.pts.length > 0 && now - this.rt0 < 1400));
        if (m && f.rushN !== this.seenN && now - (this.lastFx || 0) < 700) this.seenN = f.rushN;      // at most one flash per 0.7 s
        if (m && f.rushN !== this.seenN) { this.lastFx = now; const first = this.seenN === undefined; this.seenN = f.rushN; if (first && !f.rushT) { /* nothing to show on the first look */ } else { if (!getNoImpact()) this.#flash(); this.lastRush = now; this.rt0 = now; this.pts = []; this.rdir = new THREE.Vector3(f.vx || f.facing || 1, -(f.vy || 0), 0); if (this.rdir.lengthSq() < 1) this.rdir.set(f.facing || 1, 0, 0); this.rdir.normalize(); this.rpos = m.root.position.clone(); this.rpos.y += (f.height || 70) * 0.5; } }
        const age = (now - this.rt0) / 1000;
        for (const r of this.rr) r.visible = false;
        if (this.rt0 > 0 && age < 0.6 && this.rpos) {
            const q = new THREE.Quaternion().setFromUnitVectors(AX, this.rdir), R = (f.height || 70) * 1.2, ph = age / 0.6;
            this.rr.forEach((r, i) => {
                r.visible = true; r.position.copy(this.rpos).addScaledVector(this.rdir, (i ? 1 : -1) * (12 + 30 * ph)); r.quaternion.copy(q);
                const k = R * (0.8 + 0.5 * ph); r.scale.set(k, k, k * (0.45 + 1.2 * ph) * 0.6);
                const cp = Math.min(0.9999, (ph * 1.3 + i * 0.3) % 1) * (COLS.length - 1), ci = Math.floor(cp);
                this.tmp.copy(COLS[ci]).lerp(COLS[ci + 1], cp - ci); r.material.color.copy(this.tmp); r.material.opacity = 0.9 * (1 - ph * ph);
            });
        }
        const rushing = m && (f._rush || f.rushT > 0);
        if (m && rushing) { const p = m.root.position.clone(); p.y += (f.height || 70) * 0.5; const l = this.pts[this.pts.length - 1]; if (!l || l.p.distanceToSquared(p) > 9) this.pts.push({ p, t: now }); if (this.pts.length > 48) this.pts.shift(); }
        while (this.pts.length && now - this.pts[0].t > 900) this.pts.shift();
        const pos = this.ribbon.geometry.attributes.position, n = this.pts.length;
        if (n >= 2) {
            for (let i = 0; i < 48; i++) {
                const a = this.pts[Math.min(i, n - 1)], b = this.pts[Math.min(i + 1, n - 1)], c = this.pts[Math.max(0, Math.min(i, n - 1) - 1)];
                const dx = b.p.x - c.p.x, dy = b.p.y - c.p.y, L = Math.hypot(dx, dy) || 1, w = 3.5 * (i < n ? (0.3 + 0.7 * (i / n)) : 0.3);
                pos.setXYZ(i * 2, a.p.x - dy / L * w, a.p.y + dx / L * w, a.p.z); pos.setXYZ(i * 2 + 1, a.p.x + dy / L * w, a.p.y - dx / L * w, a.p.z);
            }
            pos.needsUpdate = true; this.ribbon.visible = true;
            this.ribbon.material.opacity = rushing ? 0.95 : Math.max(0, 1 - (now - this.pts[n - 1].t) / 900);
        } else this.ribbon.visible = false;
        return this.ribbon.visible || this.rr[0].visible;
    }
    /** the wide white air rings a final-blow victim leaves behind while flying: each is born big and shrinks and fades as it ages (visible to everyone) */
    #trail(models, now, paused) {
        let any = false;
        for (const m of models) {
            const f = m.f; if (!f || !(f.ffT > 0) || paused) continue;
            if (f._swing && !(f.ffT > 3) && f !== viewerFighter()) continue;                 // other people's swung/overdrive glides leave no ring trail (saves a lot of drawing)
            if ((m._rt = (m._rt || 0) + 1) % 3 || this.trail.length >= 28) continue;       // few, cheap rings (a cap keeps a crowd of fast bots from piling them up)
            const v = this.d.set(f.vx || 0, -(f.vy || 0), 0);
            if (v.lengthSq() < 1) continue;
            const mesh = this.tPool.pop() || new THREE.Mesh(this.tGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
            mesh.position.copy(m.root.position); mesh.position.y += (f.height || 70) * 0.5;
            mesh.quaternion.setFromUnitVectors(AX, v.normalize());
            mesh.userData = { t0: now, R: (f.height || 70) * 1.1 }; mesh.renderOrder = 5;
            this.scene.add(mesh); this.trail.push(mesh);
        }
        for (let i = this.trail.length - 1; i >= 0; i--) {
            const r = this.trail[i], a = (now - r.userData.t0) / 700;
            if (a >= 1) { this.scene.remove(r); this.tPool.push(r); this.trail.splice(i, 1); continue; }
            const k = r.userData.R * (1 - 0.85 * a);
            r.scale.set(k, k, k * 0.6);
            r.material.opacity = 0.55 * (1 - a) * (1 - a * 0.3);
            any = true;
        }
        return any;
    }
    /** Called after the main render each frame. `models` = the fighter models (render positions), `camera` = the game camera. */
    render(mainRenderer, camera, models) {
        let on = false, e = 0;
        if (S.replay) { on = S.kcImpT > 0; e = 1.2 - S.kcImpT; }
        else if (S.gameState === 'playing' && S.kcVis > 0 && S.kcFull) { on = true; e = (S.kcDur || 1.2) - S.kcT; }
        const att = on ? fighters[S.kcAtt] : null, def = on ? fighters[S.kcDef] : null;
        const ma = att && models.find(m => m.f === att), md = def && models.find(m => m.f === def);
        on = on && !!ma && !!md && e >= 0 && e < 1.25;
        const wantTrail = this.trail && this.trail.length > 0 || models.some(m => m.f && m.f.ffT > 0 && (!m.f._swing || m.f === viewerFighter() || m.f.ffT > 3)) || (viewerFighter() && (viewerFighter().rushN !== this.seenN || viewerFighter().rushT > 0 || viewerFighter()._rush || (this.pts && this.pts.length > 0) || (this.rt0 > 0 && performance.now() - this.rt0 < 700)));
        if (!this.ready && S.gameState === 'playing') { this.#init(mainRenderer); this.warm = 0; }          // build the effect canvas up front (creating it in the middle of a fight caused a hitch)
        if (!on && !wantTrail) { if (this.on) { this.on = false; if (this.canvas) this.canvas.style.display = 'none'; } return; }
        if (!this.ready) this.#init(mainRenderer);
        if (!this.on) { this.on = true; this.canvas.style.display = 'block'; }
        const size = mainRenderer.getSize(new THREE.Vector2()), pr = mainRenderer.getPixelRatio();
        if (this._w !== size.x || this._h !== size.y || this._pr !== pr) { this._w = size.x; this._h = size.y; this._pr = pr; this.renderer.setPixelRatio(pr); this.renderer.setSize(size.x, size.y, false); }
        for (const m of this.rings) m.visible = false;
        if (!on) { this._sparkOn = false; for (const q of this.sparks) q.m.visible = false; }
        const aliveT = this.#trail(models, performance.now(), S.kcVis > 0), rushT = this.#rush(models, performance.now()); this.#fxFilter(performance.now());
        if (!on) { if (!aliveT && !rushT && !models.some(m => m.f && m.f.ffT > 0 && (!m.f._swing || m.f === viewerFighter() || m.f.ffT > 3))) { this.on = false; this.canvas.style.display = 'none'; } else this.renderer.render(this.scene, camera); return; }
        // axis: attacker -> contact point (the victim)
        this.a.copy(ma.root.position); this.d.copy(md.root.position);
        { const kx = S.kcVx || 0, ky = -(S.kcVy || 0);                                  // the rings sit on the knockback line (the same line as the white streak), so they line up with it
          if (kx * kx + ky * ky > 1) this.dir.set(kx, ky, 0); else { this.dir.subVectors(this.d, this.a); if (this.dir.lengthSq() < 4) this.dir.set(att.facing || 1, 0.2, 0); }
          this.dir.normalize(); }
        this.q.setFromUnitVectors(AX, this.dir);
        const H = (def.height || 70), R = H * 1.25;
        const t = e / 1.2;
        for (let i = 0; i < 3; i++) {
            const m = this.rings[i];
            const ph = Math.min(1, Math.max(0, (e - 0.05 - i * 0.07) / 1.05));      // each ring starts a little after the one in front of it
            if (ph <= 0 || ph >= 1) { m.visible = false; continue; }
            m.visible = true;
            m.position.copy(this.d).addScaledVector(this.dir, -(26 + i * 52));       // one behind another, on the way from the attacker to the contact
            m.quaternion.copy(this.q);
            const sm = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
            const rad = ph < 0.4 ? 1 + 0.1 * (ph / 0.4) : 1.1 - 0.72 * sm((ph - 0.4) / 0.6);     // a fat ring first, then it draws in ...
            const len = 0.55 + 1.9 * sm(ph);                                                       // ... while it stretches along its axis: it ends as a stubby thick nub of air
            m.scale.set(R * rad, R * rad, R * len * 0.6);
            const cp = Math.min(0.9999, ph) * (COLS.length - 1), ci = Math.floor(cp);
            this.tmp.copy(COLS[ci]).lerp(COLS[ci + 1], cp - ci);
            m.material.color.copy(this.tmp);
            m.material.opacity = 0.9 * Math.min(1, ph / 0.1) * (1 - Math.pow(ph, 3));
        }
        // sharp line sparks: thin needles burst out of the contact point, mostly the way the victim flies, some in every direction
        if (!this._sparkOn) {
            this._sparkOn = true; const base = Math.atan2(this.dir.y, this.dir.x);
            this.sparks.forEach((q, i) => { const fwd = i % 5 < 3; q.a = fwd ? base + (Math.random() - 0.5) * 1.1 : Math.random() * Math.PI * 2; q.v = (fwd ? 420 : 260) * (0.5 + Math.random()); q.L = H * (fwd ? 2.6 : 1.7) * (0.5 + Math.random() * 0.7); q.w = 2.2 + Math.random() * 3; q.d = Math.random() * 0.12; q.hot = Math.random() < 0.5; });
        }
        for (const q of this.sparks) {
            const ph = (e - q.d) / 0.5;
            if (ph <= 0 || ph >= 1) { q.m.visible = false; continue; }
            const out = q.v * (1 - Math.pow(1 - ph, 3)) * 0.9 + H * 0.3, L = q.L * (1 - ph * 0.7);
            q.m.visible = true; q.m.position.set(this.d.x + Math.cos(q.a) * out, this.d.y + Math.sin(q.a) * out, this.d.z + 5);
            q.m.rotation.set(0, 0, q.a); q.m.scale.set(L, q.w * (1 - ph * 0.6), 1);
            q.m.material.color.set(q.hot ? '#fde047' : '#ffffff'); q.m.material.opacity = 1 - ph * ph;
        }
        this.renderer.render(this.scene, camera);
    }
}

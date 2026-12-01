// Race obstacles: spinning plus signs, projectile lanes, trap platforms (exploding stars / falling slabs) and slow-fall clouds.
// All motion comes from the race clock (S.race.t), so the host, the guests and the replay draw the same thing.
import * as THREE from 'three';
import { S } from '../gameCore.js';
import { spinAngle, shotPos, galeOf, GALE } from '../raceTracks.js';
import { fighters } from '../gameCore.js';
import { wx, wy } from './space.js';

const glow = (c, k = 2.4) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), toneMapped: false });

export function buildRaceObs(root) {
    const R = S.race, O = R.obs, g = new THREE.Group(); root.add(g);
    const theme = R.theme;
    const ups = [], cull = [];                                       // cull: far-away obstacle groups are switched off (less to draw on phones)
    const addCull = (obj, x0, x1) => { cull.push({ obj, x0, x1 }); };
    // ---- plus-sign platforms: a big cross; the level arm is the platform
    const plus = (O.plus || []).map((o) => {
        const grp = new THREE.Group(), col = theme === 'lava' ? '#fb923c' : theme === 'horizon' ? '#f0abfc' : '#22d3ee', len = o.r * 2 + 40;
        const mat = new THREE.MeshStandardMaterial({ color: 0x2a2f45, roughness: 0.5, metalness: 0.3 }), edge = glow(col, 2.2);
        for (const rot of [0, Math.PI / 2]) {
            const arm = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(len, 64, 440), mat), top = new THREE.Mesh(new THREE.BoxGeometry(len, 9, 444), edge);
            top.position.y = 32; arm.add(body, top); arm.rotation.z = rot; grp.add(arm);
        }
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(95, 95, 450, 24), glow('#fef3c7', 1.8)); hub.rotation.x = Math.PI / 2; grp.add(hub);
        g.add(grp); return { o, grp };
    });
    ups.push((t) => { for (const s of plus) { const p = s.o.p; s.grp.position.set(wx(p.x + p.w / 2), wy(s.o.by) - 20, 0); s.grp.rotation.z = -spinAngle(s.o, t); } });
    // ---- projectile lanes
    const shotGeo = new THREE.SphereGeometry(24, 12, 10), shotCol = theme === 'lava' ? '#ff5a1a' : theme === 'horizon' ? '#7dd3fc' : '#f472b6';
    const shots = [], tailGeo = new THREE.ConeGeometry(18, 80, 8);
    const shotMats = [glow(shotCol, 2.6), glow('#fde047', 2.6), glow('#7c3aed', 2.6)], tailMats = [glow(shotCol, 1.4), glow('#fde047', 1.4), glow('#7c3aed', 1.4)];      // shared materials: 48 shots at once cost no extra draw state
    ups.push(() => {
        const L = (S.race && S.race.shots) || [];
        while (shots.length < L.length) { const m = new THREE.Mesh(shotGeo, shotMats[0]); const tl = new THREE.Mesh(tailGeo, tailMats[0]); tl.rotation.z = -Math.PI / 2; tl.position.x = 52; m.add(tl); m.userData.tl = tl; g.add(m); shots.push(m); }
        shots.forEach((m, i) => { const q = L[i]; m.visible = !!q; if (q) { m.position.set(wx(q.x), wy(q.y), 0); const sc = q.k === 1 ? 1.25 : q.k === 2 ? 0.9 : 1, ki = q.k === 2 ? 2 : q.k === 1 ? 1 : 0; m.scale.set(sc, sc, sc); if (m.material !== shotMats[ki]) { m.material = shotMats[ki]; m.userData.tl.material = tailMats[ki]; } } });
    });
    // ---- checkpoint flags (every 10th platform; they ride their platform when it slides)
    const flags = (S.race.nodes || []).filter(n => n.cp).map(n => {
        const fg = new THREE.Group(), col = new THREE.Color('#38bdf8').multiplyScalar(2.2);
        const pole = new THREE.Mesh(new THREE.BoxGeometry(14, 90, 14), new THREE.MeshBasicMaterial({ color: col, toneMapped: false })); pole.position.y = 45;
        const fl = new THREE.Mesh(new THREE.PlaneGeometry(46, 26), new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, toneMapped: false })); fl.position.set(24, 76, 0);
        fg.add(pole, fl); g.add(fg); return { n, fg };
    });
    ups.push(() => { for (const f of flags) f.fg.position.set(wx((f.n.l + f.n.r) / 2), wy(f.n.y), 0); });
    // ---- clouds (zones where you sink slowly and cannot jump)
    const puffGeo = new THREE.SphereGeometry(1, 10, 8), puffMat = new THREE.MeshBasicMaterial({ color: 0xf1f5f9, transparent: true, opacity: 0.62, depthWrite: false });
    for (const z of O.cloud) {
        const n = Math.max(6, Math.round((z.x1 - z.x0) / 70)), grp = new THREE.Group();
        for (let i = 0; i < n * 2; i++) {
            const u = (i % n + 0.5) / n, row = Math.floor(i / n), m = new THREE.Mesh(puffGeo, puffMat), r = 70 + ((i * 37) % 50);
            m.scale.set(r * 1.3, r * 0.8, r * 0.9);
            m.position.set(wx(z.x0 + (z.x1 - z.x0) * u), wy(z.y0 + (z.y1 - z.y0) * (0.15 + 0.7 * ((i * 53 % 100) / 100))) + (row ? 40 : -20), (i % 3 - 1) * 60);
            grp.add(m);
        }
        g.add(grp);
    }
    // ---- trap platforms
    const dyn = O.dyn.map((d) => {
        const p = d.p, grp = new THREE.Group(), star = d.kind === 'star', lift = d.kind === 'liftU' || d.kind === 'liftD';
        const slabMat = new THREE.MeshStandardMaterial({ color: lift ? 0x7a5230 : star ? 0x2a2540 : 0x2a1d1b, roughness: 0.6, metalness: 0.3 });
        const slab = new THREE.Mesh(new THREE.BoxGeometry(p.w, 26, 300), slabMat); slab.position.y = -13;
        const edgeMat = glow(lift ? '#7be36b' : star ? '#fde047' : '#ff7a1a', 2.0), edge = new THREE.Mesh(new THREE.BoxGeometry(p.w, 5, 304), edgeMat); edge.position.y = 1;
        grp.add(slab, edge);
        let ornament = null;
        if (star) {
            const sh = new THREE.Shape(), R0 = 52, R1 = 22; for (let i = 0; i < 10; i++) { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? R1 : R0; (i ? sh.lineTo : sh.moveTo).call(sh, Math.cos(a) * r, Math.sin(a) * r); } sh.closePath();
            ornament = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 24, bevelEnabled: false }), edgeMat); ornament.position.set(0, 70, -12); grp.add(ornament);
        } else if (lift) {                                               // white hill-style circle with an arrow: up or down
            const rr = Math.min(80, p.w * 0.36), disc = new THREE.Mesh(new THREE.CircleGeometry(rr, 40), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
            disc.rotation.x = -Math.PI / 2; disc.position.set(0, 7, 0); grp.add(disc);
            const ringM = new THREE.Mesh(new THREE.RingGeometry(rr * 1.08, rr * 1.22, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.6, 1.6), toneMapped: false, side: THREE.DoubleSide }));
            ringM.rotation.x = -Math.PI / 2; ringM.position.set(0, 7, 0); grp.add(ringM);
            const tri = new THREE.Shape(); const up = d.kind === 'liftU'; tri.moveTo(0, up ? rr * 0.6 : -rr * 0.6); tri.lineTo(-rr * 0.5, up ? -rr * 0.4 : rr * 0.4); tri.lineTo(rr * 0.5, up ? -rr * 0.4 : rr * 0.4); tri.closePath();
            const arrow = new THREE.Mesh(new THREE.ShapeGeometry(tri), new THREE.MeshBasicMaterial({ color: up ? 0x16a34a : 0xdc2626, toneMapped: false, side: THREE.DoubleSide }));
            arrow.rotation.x = -Math.PI / 2; arrow.rotation.z = Math.PI; arrow.position.set(0, 8, 0); grp.add(arrow);
        } else { const keel = new THREE.Mesh(new THREE.ConeGeometry(Math.min(60, p.w * 0.25), 80, 5), slabMat); keel.rotation.x = Math.PI; keel.position.y = -66; grp.add(keel); }
        g.add(grp); return { d, grp, edgeMat, ornament, lift };
    });
    ups.push((t) => {
        for (const o of dyn) {
            const d = o.d, p = d.p; o.grp.visible = p.y < 1e5;
            if (!o.grp.visible) continue;
            if (o.lift) { o.grp.position.set(wx(p.x + p.w / 2), wy(p.y), 0); continue; }
            const arm = d.st === 1, sh = arm ? Math.sin(t * 1.4) * 5 : 0;
            o.grp.position.set(wx(p.x + p.w / 2) + sh, wy(p.y), 0);
            if (o.ornament) o.ornament.rotation.y = t * 0.05;
            const k = arm ? 0.5 + 0.5 * Math.sin(t * 0.7 * (1 + (d.tm || 0) / 20)) : 1;
            o.edgeMat.color.setRGB(arm ? 2.6 : (d.kind === 'star' ? 2.4 : 2.4), arm ? 0.5 + 1.2 * k : (d.kind === 'star' ? 2.1 : 1.0), arm ? 0.2 : (d.kind === 'star' ? 0.3 : 0.1));
        }
    });
    if (R.map === 'sunny') {                                          // gales: a pale oval of wind with streaks flying in its direction
        const gal = fighters.map(() => {
            const gg = new THREE.Group(), body = new THREE.Mesh(new THREE.CircleGeometry(0.5, 40), new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
            body.scale.set(GALE.w, GALE.h, 1); gg.add(body);
            const st = []; for (let j = 0; j < 16; j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(150, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false })); gg.add(m); st.push(m); }
            gg.visible = false; g.add(gg); return { gg, body, st };
        });
        ups.push((t) => {
            fighters.forEach((f, i) => {
                const G = gal[i]; if (!G) return; const gl = f.active && !f.out ? galeOf(f.slot, t) : null; G.gg.visible = !!gl; if (!gl) return;
                const k = Math.min(1, gl.age / 8, (60 - gl.age) / 8); G.gg.position.set(wx(f.x + gl.ox), wy(f.y + gl.oy), 20); G.gg.rotation.z = Math.atan2(gl.ay, gl.ax) * 0.0;
                G.body.material.opacity = 0.16 * k;
                G.st.forEach((m, j) => { const u = ((j * 0.137 + gl.age * 0.035) % 1), v = ((j * 0.61) % 1) - 0.5; const along = (u - 0.5) * GALE.w, across = v * GALE.h * 0.85; m.position.set(gl.ax * along - gl.ay * across, gl.ay * along + gl.ax * across, 0); m.rotation.z = Math.atan2(gl.ay, gl.ax); m.material.opacity = 0.7 * k; });
            });
        });
    }
    if ((O.spike || []).length) {                                    // big spiked hills: one extruded green dome each + two instanced spike sets in total (cheap)
        const hillMat = new THREE.MeshStandardMaterial({ color: 0x4fae5a, roughness: 0.8, metalness: 0 }), sp = [];
        for (const s of O.spike) {
            const r = (s.x1 - s.x0) / 2, cx = (s.x0 + s.x1) / 2, sg = s.dir, aW = wy(s.a), bW = wy(s.b), xl = wx(s.x0), xr = wx(s.x1), cW = wx(cx);
            const sh = new THREE.Shape();                              // outline in world units: tip end rounded
            if (sg === 1) { sh.moveTo(xl, bW); sh.lineTo(xl, aW - r); sh.absarc(cW, aW - r, r, Math.PI, 0, true); sh.lineTo(xr, bW); sh.closePath(); }
            else { sh.moveTo(xl, bW); sh.lineTo(xr, bW); sh.lineTo(xr, aW + r); sh.absarc(cW, aW + r, r, 0, Math.PI, true); sh.lineTo(xl, bW); }
            const geo = new THREE.ExtrudeGeometry(sh, { depth: 300, bevelEnabled: false, curveSegments: 28 }); geo.translate(0, 0, -150);
            const hm = new THREE.Mesh(geo, hillMat); g.add(hm); addCull(hm, s.x0, s.x1);
            // spikes standing on the hill's surface: around the round tip and down both flanks (outward = perpendicular to the surface)
            const tipY = aW - sg * r;                                   // centre of the round cap (world y)
            for (let k = 0; k <= 8; k++) { const an = Math.PI * k / 8; sp.push([cW + Math.cos(an) * r, tipY + sg * Math.sin(an) * r, Math.cos(an), sg * Math.sin(an)]); }
            for (let d = 70, ext = Math.min(Math.abs(s.b - s.a) - 80, 3000); d < ext; d += 100) if (!(s.safe || []).some(b => d >= b[0] && d <= b[1])) for (const side of [-1, 1]) sp.push([side < 0 ? xl : xr, tipY - sg * d, side, 0]);
        }
        const cone = new THREE.ConeGeometry(17, 52, 5), cap = new THREE.ConeGeometry(7, 15, 5);
        const im = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.4, metalness: 0.4 }), sp.length);
        const ic = new THREE.InstancedMesh(cap, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.25, 0.2), toneMapped: false }), sp.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), zax = new THREE.Vector3(0, 0, 1);
        sp.forEach(([x, y, ox, oy], i) => {
            q.setFromAxisAngle(zax, Math.atan2(oy, ox) - Math.PI / 2);
            m4.compose(v.set(x + ox * 22, y + oy * 22, 0), q, one); im.setMatrixAt(i, m4);
            m4.compose(v.set(x + ox * 52, y + oy * 52, 0), q, one); ic.setMatrixAt(i, m4);
        });
        g.add(im, ic);
    }
    if ((O.pspike || []).length) {                                   // deadly floor spikes: a dark plate with rows of red-tipped cones
        const rows = [-60, 0, 60], pts = []; for (const s of O.pspike) for (let x = s.x0 + 12; x < s.x1; x += 24) for (const z of rows) pts.push([x, s.y, z]);
        const cone = new THREE.ConeGeometry(11, 46, 5), cap = new THREE.ConeGeometry(5, 13, 5);
        const im = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.3, metalness: 0.6 }), pts.length);
        const ic = new THREE.InstancedMesh(cap, new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.2, 0.15), toneMapped: false }), pts.length);
        const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
        pts.forEach(([x, y, z], i) => { m4.compose(v.set(wx(x), wy(y) + 21, z), q, one); im.setMatrixAt(i, m4); m4.compose(v.set(wx(x), wy(y) + 46, z), q, one); ic.setMatrixAt(i, m4); });
        g.add(im, ic);
        for (const s of O.pspike) { const pl = new THREE.Mesh(new THREE.BoxGeometry(s.x1 - s.x0 + 16, 10, 190), new THREE.MeshStandardMaterial({ color: 0x374151, roughness: 0.5, metalness: 0.5 })); pl.position.set(wx((s.x0 + s.x1) / 2), wy(s.y) + 4, 0); g.add(pl); }
    }
    if ((O.wall || []).length) {                                     // grassy walls above and below the elevators: the same smooth rounded columns as the hills, just without spikes
        const wm = new THREE.MeshStandardMaterial({ color: 0x4fae5a, roughness: 0.8, metalness: 0 });
        for (const w of O.wall) {
            const r = (w.x1 - w.x0) / 2, cW = wx((w.x0 + w.x1) / 2), xl = wx(w.x0), xr = wx(w.x1), aW = wy(w.a), bW = wy(w.b);
            const sh = new THREE.Shape();
            if (w.side === 'up') { sh.moveTo(xl, aW); sh.lineTo(xr, aW); sh.lineTo(xr, bW + r); sh.absarc(cW, bW + r, r, 0, Math.PI, true); sh.lineTo(xl, aW); }          // upper wall: round end at the bottom
            else { sh.moveTo(xl, bW); sh.lineTo(xr, bW); sh.lineTo(xr, aW - r); sh.absarc(cW, aW - r, r, 0, Math.PI, false); sh.lineTo(xl, bW); }                                    // lower wall: round end at the top
            const geo = new THREE.ExtrudeGeometry(sh, { depth: 300, bevelEnabled: false, curveSegments: 24 }); geo.translate(0, 0, -150);
            const m = new THREE.Mesh(geo, wm); g.add(m); addCull(m, w.x0, w.x1);
        }
    }
    if ((O.box || []).length) {                                      // glass cubes: closed on top, front, back and one side; the open side is the doorway
        const glassMat = new THREE.MeshStandardMaterial({ color: 0x9fe8ff, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
        const frameMat = new THREE.LineBasicMaterial({ color: 0xd8f6ff, transparent: true, opacity: 0.85 });
        const geos = new Map(), geo = (w, h, d) => { const k = w + ':' + h + ':' + d; if (!geos.has(k)) geos.set(k, new THREE.BoxGeometry(w, h, d)); return geos.get(k); };
        const boxes = O.box.map((b) => {
            const W = b.w, T = 5, grp = new THREE.Group();
            const top = new THREE.Mesh(geo(W, T, W), glassMat); top.position.y = W / 2;
            const back = new THREE.Mesh(geo(W, W, T), glassMat); back.position.z = -W / 2;
            const front = new THREE.Mesh(geo(W, W, T), glassMat); front.position.z = W / 2;
            const wall = new THREE.Mesh(geo(T, W, W), glassMat); wall.position.x = -b.open * W / 2;       // the closed side is opposite the doorway
            const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo(W, W, W)), frameMat);
            grp.add(top, back, front, wall, edges); grp.position.y = W / 2; const out = new THREE.Group(); out.add(grp); g.add(out);
            if (!b.p) out.position.set(wx(b.x + W / 2), wy(b.y), 0);
            addCull(out, b.p ? b.p.x : b.x, (b.p ? b.p.x : b.x) + W);
            return { b, out };
        });
        ups.push(() => { for (const o of boxes) if (o.b.p) o.out.position.set(wx(o.b.p.x + o.b.w / 2), wy(o.b.p.y), 0); });
    }
    if ((O.wind || []).length) {
        const wsGeo = new THREE.BoxGeometry(220, 6, 4), wsMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false });                                     // headwind zones: a pale haze with streaks racing in the wind's direction
        const hz = O.wind.map((w) => {
            const gg = new THREE.Group(), W = w.x1 - w.x0, H = w.y1 - w.y0, body = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.1, depthWrite: false, toneMapped: false }));
            gg.add(body); const st = []; for (let j = 0; j < 24; j++) { const m = new THREE.Mesh(wsGeo, wsMat); m.rotation.z = Math.atan2(-w.ay, w.ax); gg.add(m); st.push(m); }
            gg.position.set(wx((w.x0 + w.x1) / 2), wy((w.y0 + w.y1) / 2), 10); g.add(gg); addCull(gg, w.x0, w.x1); return { w, st, W, H, gg };
        });
        ups.push((t) => { for (const h of hz) if (h.gg.visible) h.st.forEach((m, j) => { const u = ((j * 0.137 + t * 0.012) % 1), v = ((j * 0.61) % 1) - 0.5; m.position.set(h.w.ax >= 0 ? (u - 0.5) * h.W : (0.5 - u) * h.W, v * h.H * 0.9 + (0.5 - u) * h.w.ay * h.H * -0.15, 0); }); });
    }
    ups.unshift(() => {                                              // keep only what is near the racers on screen
        let lo = 1e9, hi = -1e9; for (const f of fighters) if (f.active && !f.out) { if (f.x < lo) lo = f.x; if (f.x > hi) hi = f.x; }
        if (lo > hi) return; lo -= 2600; hi += 2600;
        for (const c of cull) c.obj.visible = c.x1 > lo && c.x0 < hi;
    });
    if ((O.boost || []).length) {                                    // boost pads: a glowing plate with forward chevrons
        const tex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d'); x.fillStyle = 'rgba(250,204,21,0.25)'; x.fillRect(0, 0, 256, 128); x.strokeStyle = '#fde047'; x.lineWidth = 16; x.lineCap = 'round'; x.lineJoin = 'round';
            for (let i = 0; i < 3; i++) { x.beginPath(); x.moveTo(30 + i * 70, 24); x.lineTo(70 + i * 70, 64); x.lineTo(30 + i * 70, 104); x.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, side: THREE.DoubleSide });
        for (const b of O.boost) { const m = new THREE.Mesh(new THREE.PlaneGeometry(b.x1 - b.x0, 150), mat); m.rotation.x = -Math.PI / 2; m.position.set(wx((b.x0 + b.x1) / 2), wy(b.y) + 7, 0); g.add(m); }
        ups.push((t) => { mat.opacity = 0.75 + 0.25 * Math.sin(t * 0.2); });
    }
    if ((O.shroom || []).length) {                                   // bounce mushrooms: a pink cap on a pale stem
        const stem = new THREE.CylinderGeometry(11, 14, 22, 10), cap = new THREE.SphereGeometry(34, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2);
        const ms = new THREE.MeshStandardMaterial({ color: 0xf5e6d3, roughness: 0.7 }), mc = new THREE.MeshStandardMaterial({ color: 0xec4899, roughness: 0.5, emissive: 0x9d174d, emissiveIntensity: 0.6 }), dot = new THREE.MeshBasicMaterial({ color: 0xffffff });
        for (const m of O.shroom) {
            const cx = wx((m.x0 + m.x1) / 2), by = wy(m.y), st = new THREE.Mesh(stem, ms), cp = new THREE.Mesh(cap, mc); st.position.set(cx, by + 11, 0); cp.position.set(cx, by + 22, 0); cp.scale.set(1, 0.55, 1); g.add(st, cp);
            for (const [dx, dz] of [[-14, 8], [10, -12], [16, 14]]) { const d = new THREE.Mesh(new THREE.SphereGeometry(5, 8, 6), dot); d.position.set(cx + dx, by + 22 + 16, dz); g.add(d); }
        }
    }
    if ((O.zip || []).length) {                                      // zip lines: a taut cable between two posts
        const cm = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.8, 2.0), toneMapped: false }), pm = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 });
        for (const z of O.zip) {
            const ax = wx(z.x0), ay = wy(z.y0), bx = wx(z.x1), by = wy(z.y1), len = Math.hypot(bx - ax, by - ay);
            const cab = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, len, 6), cm); cab.position.set((ax + bx) / 2, (ay + by) / 2, 0); cab.rotation.z = Math.atan2(by - ay, bx - ax) - Math.PI / 2; g.add(cab);
            for (const [px, py, bot] of [[ax, ay, z.y0 + 250], [bx, by, z.y1 + 250]]) { const h = 250, post = new THREE.Mesh(new THREE.BoxGeometry(10, h, 10), pm); post.position.set(px, wy(bot) + h / 2, 0); g.add(post); const k = new THREE.Mesh(new THREE.SphereGeometry(10, 8, 6), cm); k.position.set(px, py, 0); g.add(k); }
        }
    }
    return { update: () => { const t = S.race ? S.race.t : 0; for (const f of ups) f(t); }, root: g };
}

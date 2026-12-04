// Grapple balls (see grappleBalls() in gameCore): a white ball, a dotted white range circle round it, a closing ring while you hold Jump, and the rope while you swing.
import * as THREE from 'three';
import { S, grappleBalls, fighters, GRAPPLE, swingPath, gpOf } from '../gameCore.js';
import { wx, wy } from './space.js';

export function buildGrapples(root) {
    const g = new THREE.Group(); root.add(g);
    const B = grappleBalls(true); if (!B.length) return { update() {} };
    const white = (o) => new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, toneMapped: false, depthWrite: false, ...o });
    const items = B.map((b) => {
        const grp = new THREE.Group(); g.add(grp);
        const ball = new THREE.Mesh(new THREE.SphereGeometry(20, 20, 14), white({ opacity: 1 })); grp.add(ball);
        const halo = new THREE.Mesh(new THREE.SphereGeometry(34, 16, 12), white({ opacity: 0.22 })); grp.add(halo);
        const pts = []; for (let i = 0; i <= 120; i++) { const a = i / 120 * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(a) * b.R, Math.sin(a) * b.R, 0)); }
        const ring = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineDashedMaterial({ color: '#ffffff', dashSize: 14, gapSize: 12, transparent: true, opacity: 0.5, toneMapped: false, depthWrite: false }));
        ring.computeLineDistances(); grp.add(ring);
        const cp = []; for (let i = 0; i <= 48; i++) { const a = i / 48 * Math.PI * 2; cp.push(new THREE.Vector3(Math.cos(a), Math.sin(a), 0)); }
        const charge = new THREE.Line(new THREE.BufferGeometry().setFromPoints(cp), new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, toneMapped: false, depthWrite: false })); charge.visible = false; grp.add(charge);
        return { b, grp, ring, ball, halo, charge };
    });
    const ropeGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(1, 0, 0)]);
    const ropes = [], dots = [], dotGeo = new THREE.SphereGeometry(1, 10, 8), yel = new THREE.MeshBasicMaterial({ color: '#facc15', toneMapped: false, depthTest: false, transparent: true, opacity: 0.95 });
    const NDOT = 26;
    return {
        update() {
            const t = performance.now() / 1000; g.visible = !(S.noGrap && !S.race);
            for (const it of items) {
                it.grp.position.set(wx(it.b.x), wy(it.b.y), 0);
                let near = 0, hold = 0;
                for (const f of fighters) { if (!f || f.stocks <= 0) continue; const gq = f && gpOf(f); if (gq && gq.b.x === it.b.x && gq.b.y === it.b.y) near = 2; else if (Math.hypot(f.x - it.b.x, f.y - it.b.y) < it.b.R) { near = Math.max(near, 1); if (f._gpHold > 0) hold = Math.max(hold, f._gpHold / GRAPPLE.hold); } }
                it.ring.material.opacity = near ? 0.85 : 0.45; it.halo.scale.setScalar(1 + 0.12 * Math.sin(t * 4) + (near ? 0.25 : 0)); it.ball.scale.setScalar(near === 2 ? 1.25 : 1);
                it.charge.visible = hold > 0; if (hold > 0) it.charge.scale.setScalar(Math.max(24, 150 * (1 - hold)));
            }
            let n = 0;
            for (const f of fighters) {
                const gq = f && gpOf(f); if (!gq) continue;
                let r = ropes[n]; if (!r) { r = new THREE.Line(ropeGeo.clone(), new THREE.LineBasicMaterial({ color: '#ffffff', toneMapped: false })); r.frustumCulled = false; g.add(r); ropes[n] = r; }
                const p = r.geometry.attributes.position; p.setXYZ(0, wx(gq.b.x), wy(gq.b.y), 0); p.setXYZ(1, wx(f.x), wy(f.y - 6), 0); p.needsUpdate = true; r.visible = true; n++;
            }
            for (let i = n; i < ropes.length; i++) ropes[i].visible = false;
            let dn = 0;                                                  // the fling line: big bold yellow dots from the swinger along the way the release will throw them
            for (const f of fighters) {
                if (!f || !gpOf(f)) continue;
                const sp = Math.hypot(f.vx, f.vy); if (sp < 1) continue;
                const pts = swingPath(f, NDOT);                       // curves with gravity, exactly where the release would send you
                for (let i = 0; i < pts.length; i++) {
                    let d = dots[dn]; if (!d) { d = new THREE.Mesh(dotGeo, yel); d.renderOrder = 20; d.frustumCulled = false; g.add(d); dots[dn] = d; }
                    const k = i / pts.length;
                    d.position.set(wx(pts[i][0]), wy(pts[i][1] - 6), 2); d.scale.setScalar(15 - 7 * k); d.visible = true; dn++;
                }
            }
            for (let i = dn; i < dots.length; i++) dots[i].visible = false;
        },
    };
}

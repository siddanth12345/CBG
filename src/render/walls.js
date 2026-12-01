// The solid side walls round every map (see sideWalls() in gameCore): tall glowing slabs with climbing grooves, in the stage's colour.
import * as THREE from 'three';
import { S, sideWalls } from '../gameCore.js';
import { wx, wy } from './space.js';

export function buildWalls(root) {
    const g = new THREE.Group(); root.add(g);
    const W = sideWalls(); if (!W) return { update() {} };
    const tint = S.theme === 'lava' ? '#f97316' : S.theme === 'horizon' ? '#a78bfa' : S.theme === 'sunny' ? '#4ade80' : '#38bdf8';
    const tex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); x.fillStyle = '#0b1220'; x.fillRect(0, 0, 64, 256); x.strokeStyle = tint; x.globalAlpha = 0.55; x.lineWidth = 3;
        for (let y = 0; y < 256; y += 32) { x.beginPath(); x.moveTo(0, y); x.lineTo(64, y); x.stroke(); } x.globalAlpha = 0.9; x.lineWidth = 5; x.beginPath(); x.moveTo(6, 0); x.lineTo(6, 256); x.moveTo(58, 0); x.lineTo(58, 256); x.stroke();
        const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const mk = (r) => { const H = r.y1 - r.y0, t = tex.clone(); t.needsUpdate = true; t.repeat.set(1, Math.max(1, H / 256));
        const m = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0, H, W.length > 2 || H < 400 ? 260 : 420), new THREE.MeshBasicMaterial({ map: t }));
        const e = new THREE.Mesh(new THREE.BoxGeometry(5, H, 264), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(2.2), toneMapped: false })); e.position.x = (r.x0 + r.x1) / 2 < 1e9 ? 0 : 0; m.add(e);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(r.x1 - r.x0 + 6, 6, 264), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(2.2), toneMapped: false })); cap.position.y = H / 2; m.add(cap);
        g.add(m); return m; };
    const meshes = W.map(mk);
    return {
        update() {
            const w = sideWalls(); if (!w) return;
            w.forEach((r, i) => { const m = meshes[i]; if (m) m.position.set(wx((r.x0 + r.x1) / 2), wy((r.y0 + r.y1) / 2), 0); });
        },
    };
}

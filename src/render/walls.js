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
    const H = W.small ? W.bottom - W.top : Math.max(2000, W.bottom - W.top), mk = () => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(1, H / 256); return new THREE.Mesh(new THREE.BoxGeometry(70, H, 420), new THREE.MeshBasicMaterial({ map: t, toneMapped: false })); };
    const L = mk(), Rr = mk(); g.add(L, Rr);
    const edge = (m, dir) => { const e = new THREE.Mesh(new THREE.BoxGeometry(5, H, 424), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(2.2), toneMapped: false })); e.position.x = -dir * 35; m.add(e); };
    edge(L, -1); edge(Rr, 1);
    return {
        update() {
            const w = sideWalls(); if (!w) return;
            const cy = wy((w.top + w.bottom) / 2);
            L.position.set(wx(w.l) - 35, cy, 0); Rr.position.set(wx(w.r) + 35, cy, 0);
        },
    };
}

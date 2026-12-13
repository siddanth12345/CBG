// All the visual-only effects: the simulation's particles / shockwaves / KO beams are
// drawn here in 3D, the `fxEvents` it emits become sparks, flashes and rings, and
// animation-driven effects (slash crescents, punch rings, dash ghosts) are spawned by
// the fighter models through the small API at the bottom of this class.
import { getReduceFlash, lowGfx, getNoFx } from '../gfx.js';
import * as THREE from 'three';
import { S, p1, fighters, particles, shockwaves, koBeams, fxEvents, mouse, orbs, CHARGE_MAX, BLAST_ZONES } from '../gameCore.js';
import { wx, wy, clamp01, lerp, smooth, D2R } from './space.js';
import { getHitboxes } from '../gfx.js';
import { FireTrail } from './fireTrail.js';
import { buildSword } from './swordModel.js';

// colours per character style (main, bright)
const PAL = { drill: ['#f59e0b', '#fde68a'], core: ['#a78bfa', '#ede9fe'], iron: ['#94a3b8', '#e2e8f0'], wind: ['#6ee7b7', '#ecfdf5'], fire: ['#fb923c', '#fde047'], water: ['#38bdf8', '#e0f2fe'], volt: ['#facc15', '#fef9c3'], dark: ['#7c3aed', '#c4b5fd'], rock: ['#a8a29e', '#d6d3d1'] };
const pal = (c) => PAL[String(c || 'core').replace(/[!@]/g, '')] || PAL.core;

const ADD = THREE.AdditiveBlending;

function mergeGeos(list) {
    const pos = [], nor = [];
    for (const { geo, mat } of list) {
        let g = geo.index ? geo.toNonIndexed() : geo.clone();
        if (mat) g.applyMatrix4(mat);
        pos.push(...g.attributes.position.array);
        nor.push(...g.attributes.normal.array);
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return out;
}

function starGeometry(points = 8, inner = 0.22) {
    const s = new THREE.Shape();
    for (let i = 0; i < points * 2; i++) {
        const r = i % 2 === 0 ? 1 : inner;
        const a = (i / (points * 2)) * Math.PI * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        if (i === 0) s.moveTo(x, y); else s.lineTo(x, y);
    }
    s.closePath();
    return new THREE.ShapeGeometry(s);
}

function crescentGeometry(radius, width, a0, a1, mirror, seg = 44) {
    const pos = [], tt = [], vv = [], idx = [];
    for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        let ang = lerp(a0, a1, t);
        if (mirror) ang = 180 - ang;
        const r = ang * D2R;
        const w = width * Math.pow(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, t))), 0.65);
        const rin = radius - w * 0.55, rout = radius + w * 0.45;
        pos.push(Math.cos(r) * rin, Math.sin(r) * rin, 0, Math.cos(r) * rout, Math.sin(r) * rout, 0);
        tt.push(t, t); vv.push(0, 1);
        if (i < seg) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(tt, 1));
    g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
    g.setIndex(idx);
    return g;
}

const CRESCENT_VS = `attribute float aT; attribute float aV; varying float vT; varying float vV;
    void main(){ vT = aT; vV = aV; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const CRESCENT_FS = `uniform vec3 uColor; uniform float uReveal; uniform float uFade; varying float vT; varying float vV;
    void main(){
        float head = smoothstep(uReveal, uReveal - 0.04, vT);            // not yet swept
        float tail = smoothstep(uReveal - 0.75, uReveal - 0.05, vT);      // older part fades
        float edge = 1.0 - abs(vV - 0.5) * 1.6;
        float a = head * tail * clamp(edge, 0.0, 1.0) * uFade;
        vec3 c = mix(uColor, vec3(1.0), smoothstep(0.35, 1.0, edge) * 0.8);
        gl_FragColor = vec4(c * 1.8, a);
    }`;


/** Procedural magma ball textures: a dark red crust broken by a network of cracks (Voronoi edges). The same crack map drives
 *  the glow (yellow-hot core, orange rim) and a height map so the cracks are sunken between raised crust plates (real depth under light). */
let _magma = null;
function magmaTextures() {
    if (_magma) return _magma;
    const W = 512, H = 256, N = 70;
    const pts = Array.from({ length: N }, () => [Math.random() * W, Math.random() * H]);
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    const cc = mk(), gc = mk(), hc = mk();
    const cx = cc.getContext('2d'), gx = gc.getContext('2d'), hx = hc.getContext('2d');
    const ci = cx.createImageData(W, H), gi = gx.createImageData(W, H), hi = hx.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        let d1 = 1e9, d2 = 1e9;
        for (const [px, py] of pts) {
            let dx = Math.abs(x - px); if (dx > W / 2) dx = W - dx;            // wraps round the sphere
            const dy = (y - py) * 2;                                              // equirect stretches vertically less than horizontally near the poles, close enough
            const d = Math.hypot(dx, dy);
            if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        const e = d2 - d1;                                                      // 0 on a crack, grows toward a plate's middle
        const core = Math.max(0, 1 - e / 4.2), rim = Math.max(0, 1 - e / 8);
        const n = 0.5 + 0.5 * Math.sin(x * 0.21 + Math.sin(y * 0.33) * 2.0) * Math.sin(y * 0.27 + Math.sin(x * 0.17));
        const o = (y * W + x) * 4;
        // crust: dark red, slightly mottled, a touch brighter near the cracks
        ci.data[o] = 44 + 24 * n + 40 * rim; ci.data[o + 1] = 6 + 4 * n + 10 * rim; ci.data[o + 2] = 6 + 3 * n; ci.data[o + 3] = 255;
        // glow: yellow-white in the crack, orange at the lips, nothing on the crust
        const g = core, r2 = Math.pow(rim, 2.2);
        gi.data[o] = Math.min(255, 255 * (g + r2 * 0.45)); gi.data[o + 1] = Math.min(255, 235 * g + 50 * r2); gi.data[o + 2] = Math.min(255, 120 * g * g); gi.data[o + 3] = 255;
        // height: plates stand proud, cracks are sunken
        const hgt = Math.min(1, e / 8) * (0.8 + 0.2 * n);
        hi.data[o] = hi.data[o + 1] = hi.data[o + 2] = 255 * hgt; hi.data[o + 3] = 255;
    }
    cx.putImageData(ci, 0, 0); gx.putImageData(gi, 0, 0); hx.putImageData(hi, 0, 0);
    const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    _magma = { color: T(cc, true), glow: T(gc, true), height: T(hc, false) };
    return _magma;
}

export class Effects {
    constructor(scene) {
        this.scene = scene;
        this.timed = [];
        this.colorCache = new Map();
        this.tmpM = new THREE.Matrix4();
        this.tmpQ = new THREE.Quaternion();
        this.tmpV = new THREE.Vector3();
        this.tmpS = new THREE.Vector3();
        this.tmpC = new THREE.Color();
        this.up = new THREE.Vector3(0, 1, 0);
        this.stageTop = 0;

        this.flames = new FireTrail(scene);
        this.starGeo = starGeometry(8, 0.2);
        this.starGeo4 = starGeometry(4, 0.16);
        this.sdN = 320;
        this.sdMesh = new THREE.InstancedMesh(this.starGeo4, new THREE.MeshBasicMaterial({
            color: 0xffffff, transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide,
        }), this.sdN);
        this.sdMesh.frustumCulled = false; this.sdMesh.renderOrder = 6; this.sdMesh.count = 0;
        this.sdMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.sdN * 3), 3);
        scene.add(this.sdMesh);
        this.sdPhase = 0;
        this.ringGeo = new THREE.RingGeometry(0.86, 1, 56);

        // ---- core particles (instanced)
        this.MAXP = 280;
        this.pMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({
            transparent: true, blending: ADD, depthWrite: false, toneMapped: false,
        }), this.MAXP);
        this.pMesh.frustumCulled = false; this.pMesh.renderOrder = 5;
        this.pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.pMesh.setColorAt(0, new THREE.Color());
        this.pMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.pMesh.count = 0;
        scene.add(this.pMesh);

        // ---- sparks (stretched streaks)
        this.MAXS = 100; this.sCap = 100;
        this.sparks_ = [];
        this.sMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({
            transparent: true, blending: ADD, depthWrite: false, toneMapped: false,
        }), this.MAXS);
        this.sMesh.frustumCulled = false; this.sMesh.renderOrder = 6;
        this.sMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.sMesh.setColorAt(0, new THREE.Color());
        this.sMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.sMesh.count = 0;
        scene.add(this.sMesh);

        this.bMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({
            transparent: true, depthWrite: false, toneMapped: false,
        }), this.MAXS);
        this.bMesh.frustumCulled = false; this.bMesh.renderOrder = 6;
        this.bMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.bMesh.setColorAt(0, new THREE.Color());
        this.bMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.bMesh.count = 0;
        scene.add(this.bMesh);

        // ---- dash ghosts (instanced silhouettes)
        const ghostGeo = mergeGeos([
            { geo: new THREE.CapsuleGeometry(11, 24, 4, 10), mat: new THREE.Matrix4().makeTranslation(0, -8, 0) },
            { geo: new THREE.SphereGeometry(9.5, 12, 10), mat: new THREE.Matrix4().makeTranslation(0, 22, 0) },
        ]);
        this.MAXG = 32;
        this.gMesh = new THREE.InstancedMesh(ghostGeo, new THREE.MeshBasicMaterial({
            transparent: true, blending: ADD, depthWrite: false, toneMapped: false,
        }), this.MAXG);
        this.gMesh.frustumCulled = false; this.gMesh.renderOrder = 4;
        this.gMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.gMesh.setColorAt(0, new THREE.Color());
        this.gMesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
        this.gMesh.count = 0;
        scene.add(this.gMesh);

        // ---- shockwaves (pool of shader quads)
        this.swPool = [];
        for (let i = 0; i < 6; i++) {
            const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
                transparent: true, depthWrite: false, blending: ADD,
                uniforms: { uR: { value: 1 }, uW: { value: 12 }, uA: { value: 1 }, uC: { value: new THREE.Color('#38bdf8') }, uSize: { value: 1 } },
                vertexShader: `varying vec2 vP; uniform float uSize; void main(){ vP = position.xy * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
                fragmentShader: `varying vec2 vP; uniform float uR; uniform float uW; uniform float uA; uniform vec3 uC;
                    void main(){ float d = length(vP); float x = abs(d - uR);
                        float core = smoothstep(uW, 0.0, x); float halo = smoothstep(uW * 5.0, 0.0, x) * 0.25;
                        float a = (core + halo) * uA; gl_FragColor = vec4(uC * (1.2 + core * 1.8), a); }`,
            }));
            m.visible = false; m.frustumCulled = false; m.renderOrder = 3; scene.add(m); this.swPool.push(m);
        }

        // ---- KO beams
        this.beamPool = [];
        const beamGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
        for (let i = 0; i < 6; i++) {
            const g = new THREE.Group();
            const outer = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#38bdf8').multiplyScalar(1.8), transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
            const inner = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0f2fe').multiplyScalar(2.4), transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
            g.add(outer, inner); g.userData = { outer, inner }; g.visible = false; g.renderOrder = 6; scene.add(g); this.beamPool.push(g);
        }

        this.showHB = getHitboxes(); window.addEventListener('cbg-hb', () => { this.showHB = getHitboxes(); });
        // ---- red damage hitboxes only (Umbra catch = yellow hat arc trail in fighterModel)
        this.hbPool = [];
        const hbGeo = new THREE.BoxGeometry(1, 1, 1);
        const hbEdges = new THREE.EdgesGeometry(hbGeo);
        for (let i = 0; i < 8; i++) {
            const m = new THREE.Mesh(hbGeo, new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.16, depthWrite: false, blending: ADD, toneMapped: false }));
            m.add(new THREE.LineSegments(hbEdges, new THREE.LineBasicMaterial({ color: 0xff5a5a, transparent: true, opacity: 0.75, toneMapped: false })));
            m.visible = false; m.renderOrder = 5; scene.add(m); this.hbPool.push(m);
            const tw = m.clone(true); tw.visible = false; scene.add(tw); m.userData.tw = tw;
        }

        // ---- CBG Core orbs (projectiles) and the charge orbs held by fighters
        const orbCore = new THREE.SphereGeometry(1, 24, 18);
        const mkOrb = () => {
            const g = new THREE.Group();
            const core = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
            const mid = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, blending: ADD, depthWrite: false, toneMapped: false }));
            const halo = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, blending: ADD, depthWrite: false, toneMapped: false }));
            mid.scale.setScalar(1.35); halo.scale.setScalar(2.1);
            g.add(core, mid, halo); g.userData = { core, mid, halo };
            // other projectile designs (each character's own): rock, void orb, bubble
            const rock = new THREE.Group();
            const rm = new THREE.MeshStandardMaterial({ color: 0x78716c, flatShading: true, roughness: 1, metalness: 0, emissive: 0x3b3531, emissiveIntensity: 0.9 });
            rock.add(new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), rm));
            const chip = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshStandardMaterial({ color: 0x57534e, flatShading: true, roughness: 1, emissive: 0x292524, emissiveIntensity: 0.9 }));
            chip.position.set(0.55, 0.45, 0.35); rock.add(chip);
            const vein = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fb923c').multiplyScalar(1.5), transparent: true, opacity: 0.5, blending: ADD, depthWrite: false, toneMapped: false }));
            vein.position.set(-0.25, -0.2, 0.5); rock.add(vein);
            const sw = new THREE.Group();                                           // the same projectile as a sword model (Umbra's stored falling sword)
            const steel = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.3, metalness: 0.8, emissive: 0x64748b, emissiveIntensity: 0.6 });
            const blade = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.34, 0.14), steel); blade.position.x = 0.55; sw.add(blade);
            const tip = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.5, 4), steel); tip.rotation.z = -Math.PI / 2; tip.position.x = 2.1; sw.add(tip);
            const guard = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.1, 0.2), new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, metalness: 0.6 })); guard.position.x = -0.75; sw.add(guard);
            const hilt = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8), new THREE.MeshStandardMaterial({ color: 0x57534e })); hilt.rotation.z = Math.PI / 2; hilt.position.x = -1.25; sw.add(hilt);
            sw.visible = false; rock.add(sw); rock.userData.sw = sw;
            const voidG = new THREE.Group();
            voidG.add(new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: 0x07030f, toneMapped: false })));
            const vr = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color('#a855f7').multiplyScalar(2.2), transparent: true, opacity: 0.9, blending: ADD, depthWrite: false, toneMapped: false }));
            const vr2 = vr.clone(); vr2.rotation.x = 1.1; voidG.add(vr, vr2);
            voidG.add(new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: new THREE.Color('#7c3aed').multiplyScalar(1.4), transparent: true, opacity: 0.22, blending: ADD, depthWrite: false, toneMapped: false })).translateZ(0).clone());
            voidG.children[3].scale.setScalar(1.7);
            const bub = new THREE.Group();
            bub.add(new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: new THREE.Color('#7dd3fc').multiplyScalar(1.4), transparent: true, opacity: 0.2, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })));
            bub.add(new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0f2fe').multiplyScalar(2), transparent: true, opacity: 0.85, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })));
            const hl = new THREE.Mesh(new THREE.RingGeometry(0.62, 0.7, 24, 1, 2.2, 1.3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, toneMapped: false, side: THREE.DoubleSide }));
            hl.position.z = 0.05; bub.add(hl);
            // Ember's detached fire rocket (points along +x)
            const rk = new THREE.Group();
            const rbody = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.6, 12), new THREE.MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, emissiveIntensity: 0.9, roughness: 0.5 })); rbody.rotation.z = Math.PI / 2;
            const rnose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 12), new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0x92400e, emissiveIntensity: 0.8, roughness: 0.4 })); rnose.rotation.z = -Math.PI / 2; rnose.position.x = 1.25;
            const rband = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.22, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde047').multiplyScalar(1.4), toneMapped: false })); rband.rotation.z = Math.PI / 2; rband.position.x = 0.35;
            const fins = new THREE.Group();
            for (let i = 0; i < 3; i++) { const fin = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0x7f1d1d, flatShading: true })); fin.position.x = -0.7; fin.position.y = Math.sin(i * 2.09) * 0.5; fin.position.z = Math.cos(i * 2.09) * 0.5; fin.rotation.x = i * 2.09; fins.add(fin); }
            const rflame = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.9, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fb923c').multiplyScalar(1.8), transparent: true, opacity: 0.85, blending: ADD, depthWrite: false, toneMapped: false })); rflame.rotation.z = Math.PI / 2; rflame.position.x = -1.7;
            const rflame2 = rflame.clone(); rflame2.material = rflame.material.clone(); rflame2.material.color.set('#fde047').multiplyScalar(2); rflame2.scale.set(0.55, 0.65, 0.55); rflame2.position.x = -1.45;
            rk.add(rbody, rnose, rband, fins, rflame, rflame2);
            // Volt's thunder ball: white-hot core, crackling rings
            const th = new THREE.Group();
            th.add(new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fffbeb').multiplyScalar(2), toneMapped: false })));
            const tglow = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde047').multiplyScalar(2), transparent: true, opacity: 0.35, blending: ADD, depthWrite: false, toneMapped: false })); tglow.scale.setScalar(1.8); th.add(tglow);
            const tr1 = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.07, 6, 7), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde047').multiplyScalar(2.4), blending: ADD, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false }));
            const tr2 = tr1.clone(); tr2.rotation.x = 1.2; th.add(tr1, tr2);
            // charge-orb decorations: rocks on a boulder (Terra), a swirl of fireworks (Ember)
            const chips = new THREE.Group(), fw = new THREE.Group();
            for (let i = 0; i < 7; i++) {
                const ch = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34 + (i % 3) * 0.07, 0), new THREE.MeshStandardMaterial({ color: i % 2 ? 0x78716c : 0x57534e, flatShading: true, roughness: 1, emissive: 0x292524, emissiveIntensity: 0.8 }));
                const a = i * 2.4, e = (i / 7) * 2.6 - 1.3; ch.position.set(Math.cos(a) * Math.cos(e) * 1.05, Math.sin(e) * 1.05, Math.sin(a) * Math.cos(e) * 1.05); chips.add(ch);
            }
            const FW = ['#fb923c', '#fde047', '#f472b6', '#38bdf8', '#a3e635', '#f87171', '#c084fc', '#ffffff'];
            for (let i = 0; i < 8; i++) { const b = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({ color: new THREE.Color(FW[i]).multiplyScalar(2.2), toneMapped: false })); b.scale.setScalar(0.2 + (i % 3) * 0.04); fw.add(b); }
            // Ember Fireball Roll: cracked magma → white fire → blue fire (diameter ≈ fighter)
            const magma = new THREE.Group();
            const mt = magmaTextures();
            const magmaRock = new THREE.Mesh(
                new THREE.SphereGeometry(1, 56, 36),
                new THREE.MeshStandardMaterial({ color: 0xffffff, map: mt.color, bumpMap: mt.height, bumpScale: 5, roughness: 0.92, metalness: 0.05, emissive: 0xffffff, emissiveMap: mt.glow, emissiveIntensity: 1.2 })
            );
            magma.add(magmaRock);
            const magmaGlow = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({
                color: new THREE.Color('#ef4444').multiplyScalar(1.8), transparent: true, opacity: 0.35, blending: ADD, depthWrite: false, toneMapped: false
            }));
            magmaGlow.scale.setScalar(1.08);
            magma.add(magmaGlow);
            const magmaFire = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({
                color: new THREE.Color('#f8fafc').multiplyScalar(1.6), transparent: true, opacity: 0, blending: ADD, depthWrite: false, toneMapped: false
            }));
            magmaFire.scale.setScalar(1.12);
            magma.add(magmaFire);
            const magmaHalo = new THREE.Mesh(orbCore, new THREE.MeshBasicMaterial({
                color: new THREE.Color('#38bdf8').multiplyScalar(1.4), transparent: true, opacity: 0, blending: ADD, depthWrite: false, toneMapped: false
            }));
            magmaHalo.scale.setScalar(1.35);
            magma.add(magmaHalo);
            magma.visible = false;

            rock.visible = voidG.visible = bub.visible = rk.visible = th.visible = chips.visible = fw.visible = false;
            g.add(rock, voidG, bub, rk, th, chips, fw, magma);
            Object.assign(g.userData, { rock, voidG, bub, vr, vr2, rk, th, tr1, tr2, chips, fw, rflame, rflame2, magma, magmaRock, magmaGlow, magmaFire, magmaHalo });
            g.visible = false; g.renderOrder = 6; this.scene.add(g);
            return g;
        };
        this.orbPool = []; for (let i = 0; i < 24; i++) this.orbPool.push(mkOrb());
        this.chargePool = Array.from({ length: 8 }, () => mkOrb());
        this.chargeT = 0;

        // ---- aim line (player -> cursor), dashed like the original
        const lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
        this.aim = new THREE.Line(lg, new THREE.LineDashedMaterial({ color: new THREE.Color('#22d3ee').multiplyScalar(1.4), dashSize: 22, gapSize: 16, transparent: true, opacity: 0.5, toneMapped: false }));
        this.aim.frustumCulled = false; this.aim.visible = false; this.aim.renderOrder = 4;
        scene.add(this.aim);
    }

    setStageTop(y) { this.stageTop = y; }

    color(hex) {
        let c = this.colorCache.get(hex);
        if (!c) { c = new THREE.Color(hex); this.colorCache.set(hex, c); }
        return c;
    }

    // ============================================================ public spawners
    /** expanding ring. plane: 'screen' (faces the camera) or 'ground' (flat on the stage). */
    ring(pos, r0, r1, life, color, plane = 'screen') {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.7), transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(this.ringGeo, mat);
        m.position.copy(pos);
        if (plane === 'ground') m.rotation.x = -Math.PI / 2; else m.position.z += 6;
        m.renderOrder = 6;
        this.scene.add(m);
        this.timed.push({ obj: m, t: 0, dur: life, step: (u) => {
            const e = 1 - Math.pow(1 - u, 3);
            m.scale.setScalar(lerp(r0, r1, e)); mat.opacity = (1 - u) * 0.95;
        }, free: () => { mat.dispose(); } });
    }

    /** a ball of mini drills: cones on a fibonacci sphere, shooting out then holding, then fading */
    drillBall(pos, dia, life) {
        const g = new THREE.Group(), N = lowGfx() ? 26 : 56, R = dia / 2, coneGeo = new THREE.ConeGeometry(R * 0.07, R * 0.34, 8), ridgeGeo = new THREE.TorusGeometry(R * 0.045, R * 0.008, 4, 10);
        const silver = new THREE.MeshBasicMaterial({ color: '#cbd5e1', toneMapped: false, transparent: true }), amber = new THREE.MeshBasicMaterial({ color: '#fbbf24', toneMapped: false, transparent: true });
        const items = [];
        for (let i = 0; i < N; i++) {
            const y = 1 - (i + 0.5) / N * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963, dir = new THREE.Vector3(Math.cos(th) * rr, y, Math.sin(th) * rr);
            const h = new THREE.Group(); const c = new THREE.Mesh(coneGeo, silver); c.position.y = R * 0.17; h.add(c);
            const t = new THREE.Mesh(ridgeGeo, amber); t.rotation.x = Math.PI / 2; t.position.y = R * 0.1; h.add(t);
            h.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); h.userData.dir = dir; g.add(h); items.push(h);
        }
        g.position.copy(pos); g.position.z += 4; g.renderOrder = 8; this.scene.add(g);
        this.timed.push({ obj: g, t: 0, dur: life, step: (u) => {
            const out = Math.min(1, u / 0.25), e = 1 - Math.pow(1 - out, 3), fade = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1;
            for (const h of items) { h.position.copy(h.userData.dir).multiplyScalar(R * 0.62 * e); h.scale.setScalar(0.4 + 0.6 * e); h.rotateY(0.5); }
            silver.opacity = amber.opacity = fade;
        }, free: () => { silver.dispose(); amber.dispose(); coneGeo.dispose(); ridgeGeo.dispose(); } });
    }

    /** solid drill: silver cone with amber ridges and a soft amber glow; size is a multiplier on a ~110 px base */
    drillBit(pos, size, ang, life, fin, ghost) {
        // the geometry and materials are built once per variant and shared: this is called every frame for the finisher drill
        const key = ghost ? 'g' : fin ? 'f' : 'p'; this._dbT = this._dbT || {};
        if (!this._dbT[key]) {
            const g = new THREE.Group();
            const cone = new THREE.Mesh(new THREE.ConeGeometry(34, 110, 18, 1), new THREE.MeshBasicMaterial({ color: '#cbd5e1', toneMapped: false }));
            cone.rotation.z = -Math.PI / 2; g.add(cone);
            for (let k = 0; k < 4; k++) { const t = new THREE.Mesh(new THREE.TorusGeometry(30 - k * 6, 3.2, 6, 20), new THREE.MeshBasicMaterial({ color: '#fbbf24', toneMapped: false })); t.rotation.y = Math.PI / 2; t.position.x = -30 + k * 24; t.scale.setScalar(1); g.add(t); }
            const glow = new THREE.Mesh(new THREE.ConeGeometry(48, 130, 14, 1), new THREE.MeshBasicMaterial({ color: '#f59e0b', transparent: true, opacity: 0.28, blending: ADD, depthWrite: false, toneMapped: false })); glow.rotation.z = -Math.PI / 2; g.add(glow);
            if (fin) {                                             // the finisher drill: blue, and the bigger it is the faster it spins; winds of four colours swirl round it in a helix
                const blue = new THREE.Color('#38bdf8');
                g.children.forEach((c, i) => { if (c.material && i > 0) c.material.color.copy(blue); });
                cone.material.color.set('#bfdbfe');
                const cols = ['#a855f7', '#fb923c', '#ec4899', '#ef4444'], wind = [];
                for (let w = 0; w < 4; w++) {
                    const pts = []; for (let i = 0; i <= 40; i++) { const k = i / 40, a = k * Math.PI * 6 + w * Math.PI / 2, r = 46 - k * 28; pts.push(new THREE.Vector3(-40 + k * 120, Math.cos(a) * r, Math.sin(a) * r)); }
                    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 2.4 + w * 0.2, 5, false), new THREE.MeshBasicMaterial({ color: cols[w], transparent: true, opacity: 0.8, blending: ADD, depthWrite: false, toneMapped: false })); tube.userData.w = 1; g.add(tube); wind.push(tube);
                }
            }
            if (ghost) g.traverse((c) => { if (c.material) { c.material = c.material.clone(); c.material.color.set('#ef4444'); c.material.transparent = true; c.material.opacity = 0.3; c.material.depthWrite = false; } });      // the pre-fire preview: a see-through red drill
            this._dbT[key] = g;
        }
        const g = this._dbT[key].clone(true), wind = g.children.filter(c => c.userData.w);
        g.position.copy(pos); g.position.z += 10; g.rotation.z = -ang; g.scale.setScalar(size); g.renderOrder = 8;
        this.scene.add(g);
        this.timed.push({ obj: g, t: 0, dur: life, step: (u) => { const sp = fin ? 0.5 + size * 0.5 : 0.6; g.children[0].rotation.x += sp; wind.forEach((w, i) => { w.rotation.x += sp * (1 + i * 0.12); }); } });
    }

    /** a bright flash star billboard */
    star(pos, size, color, life = 0.16, points = 8) {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2.2), transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(points === 4 ? this.starGeo4 : this.starGeo, mat);
        m.position.copy(pos); m.position.z += 8; m.rotation.z = Math.random() * 3; m.renderOrder = 7;
        this.scene.add(m);
        this.timed.push({ obj: m, t: 0, dur: life, step: (u) => {
            m.scale.setScalar(size * lerp(0.35, 1.05, 1 - Math.pow(1 - u, 2))); mat.opacity = (1 - u * u) * (getReduceFlash() ? 0.3 : 1);
            m.rotation.z += 0.04;
        }, free: () => mat.dispose() });
    }

    /** sweeping crescent slash. a0 -> a1 in degrees for a right-facing fighter (mirrored for left). */
    crescent(center, facing, a0, a1, radius, width, color, life = 0.34) {
        const geo = crescentGeometry(radius, width, a0, a1, facing < 0);
        const mat = new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, blending: ADD, side: THREE.DoubleSide,
            uniforms: { uColor: { value: new THREE.Color(color) }, uReveal: { value: 0 }, uFade: { value: 1 } },
            vertexShader: CRESCENT_VS, fragmentShader: CRESCENT_FS,
        });
        const m = new THREE.Mesh(geo, mat);
        m.position.copy(center); m.position.z += 7; m.renderOrder = 7;
        this.scene.add(m);
        this.timed.push({ obj: m, t: 0, dur: life, step: (u) => {
            mat.uniforms.uReveal.value = lerp(0.02, 1.25, smooth(u / 0.5));
            mat.uniforms.uFade.value = 1 - smooth((u - 0.45) / 0.55);
            m.scale.setScalar(1 + u * 0.12);
        }, free: () => { geo.dispose(); mat.dispose(); } });
    }

    /** radial spark streaks. dir: undefined = all around, 'up' / 'down' bias */
    sparks(pos, color, count, speed, life = 0.3, dir) {
        count = Math.max(Math.ceil(count * (S.fxLod || 1)), Math.min(count, 4));   // low graphics still keeps a few sparks so every move reads
        const col = new THREE.Color(color).multiplyScalar(2);
        for (let i = 0; i < count; i++) {
            if (this.sparks_.length >= this.sCap) this.sparks_.splice(0, this.sparks_.length - this.sCap + 1);     // full: the oldest spark goes, never the new one
            let a = Math.random() * Math.PI * 2;
            if (dir === 'up') a = Math.PI / 2 + (Math.random() - 0.5) * 2.4;
            if (dir === 'down') a = -Math.PI / 2 + (Math.random() - 0.5) * 2.4;
            const s = speed * (0.45 + Math.random() * 0.75);
            this.sparks_.push({
                p: pos.clone(), v: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * s * 0.35),
                t: 0, life: life * (0.6 + Math.random() * 0.7), c: col,
            });
        }
    }

    balls(pos, color, count, speed, life = 0.75) {
        count = Math.max(Math.ceil(count * (S.fxLod || 1)), Math.min(count, 4));   // low graphics still keeps a few sparks so every move reads
        const col = new THREE.Color(color);
        for (let i = 0; i < count; i++) {
            if (this.sparks_.length >= this.sCap) this.sparks_.splice(0, this.sparks_.length - this.sCap + 1);     // full: the oldest spark goes, never the new one
            const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.15;
            const s = speed * (0.35 + Math.random() * 0.7);
            this.sparks_.push({
                p: pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, 0)),
                v: new THREE.Vector3(Math.cos(a) * s * 0.28, Math.sin(a) * s, (Math.random() - 0.5) * 12),
                t: 0, life: life * (0.7 + Math.random() * 0.5), c: col, ball: true, r: 3.2 + Math.random() * 4.6,
            });
        }
    }

    /** directional spark spray (used for hits) */
    spray(pos, angle, color, count, speed, spread = 0.9, life = 0.32) {
        count = Math.max(Math.ceil(count * (S.fxLod || 1)), Math.min(count, 4));   // low graphics still keeps a few sparks so every move reads
        const col = new THREE.Color(color).multiplyScalar(2);
        for (let i = 0; i < count; i++) {
            if (this.sparks_.length >= this.sCap) this.sparks_.splice(0, this.sparks_.length - this.sCap + 1);     // full: the oldest spark goes, never the new one
            const a = angle + (Math.random() - 0.5) * spread;
            const s = speed * (0.4 + Math.random() * 0.9);
            this.sparks_.push({
                p: pos.clone(), v: new THREE.Vector3(Math.cos(a) * s, Math.sin(a) * s, (Math.random() - 0.5) * s * 0.3),
                t: 0, life: life * (0.6 + Math.random() * 0.7), c: col,
            });
        }
    }

    /** light pillar (respawn / KO) */
    pillar(pos, color, height = 640, life = 0.7, radius = 15) {
        const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2), transparent: true, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
        const m = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, height, 20, 1, true), mat);
        m.position.set(pos.x, pos.y + height / 2 - 40, pos.z); m.renderOrder = 5;
        this.scene.add(m);
        this.timed.push({ obj: m, t: 0, dur: life, step: (u) => {
            const w = radius * (1 - u) * (1 + 0.5 * Math.sin(u * 20));
            m.scale.set(Math.max(0.01, w), 1, Math.max(0.01, w)); mat.opacity = (1 - u) * 0.8;
        }, free: () => { m.geometry.dispose(); mat.dispose(); } });
    }

    respawn(pos, color) {
        this.pillar(pos, color, 700, 1.0, 20);                        // the 1 s pre-spawn light
        this.ring(pos, 4, 70, 0.9, color, 'screen');
        this.sparks(pos, color, 26, 260, 0.9, 'down');
    }

    // ============================================================ per-frame
    clearEvents() { fxEvents.length = 0; }

    #consumeEvents() {
        // No Array.shift() — O(n²) drains caused late-match lag when events piled up
        const queue = fxEvents;
        if (getNoFx()) { queue.length = 0; return; }
        if (queue.length > 28) {                                       // too many at once: drop the small stuff first, never the big set pieces (this used to swallow one of Ember's two pillars)
            const DROP = new Set(['hit', 'trail', 'burn', 'gust', 'ember', 'flame', 'spiral', 'lspiral', 'zigzag', 'heal', 'pickup', 'poolmove']);     // only these repeat so much that losing some is fine: shields, blocks, counters, KOs, explosions are never skipped
            for (let i = 0; i < queue.length && queue.length > 28; i++) if (DROP.has(queue[i].type)) { queue.splice(i, 1); i--; }
            if (queue.length > 70) queue.splice(0, queue.length - 70);
        }
        for (let ei = 0; ei < queue.length && ei < 80; ei++) {         // events queued while consuming (the whirlpool) are handled in the same pass
            const e = queue[ei];
            const pos = new THREE.Vector3(wx(e.x), wy(e.y), 0);
            switch (e.type) {
                case 'hit': {
                    const force = e.a || 10, ang = -e.b; // sim y is flipped
                    this.star(pos, 24 + force * 1.2, '#fde68a', 0.16);
                    this.ring(pos, 5, 30 + force * 1.2, 0.24, '#fbbf24', 'screen');
                    if (lowGfx()) this.sparks(pos, '#ffffff', 3, 140, 0.14);
                    else { this.spray(pos, ang, '#fcd34d', Math.min(12, 4 + Math.floor(force * 0.35)), 240 + force * 8, 0.55); this.sparks(pos, '#ffffff', 4, 160, 0.16); }
                    break;
                }
                case 'block':
                    this.ring(pos, 10, 62, 0.28, '#22d3ee', 'screen'); this.star(pos, 34, '#a5f3fc', 0.14, 4);
                    this.sparks(pos, '#67e8f9', lowGfx() ? 4 : 8, 200, 0.25);
                    break;
                case 'grab':
                    this.ring(pos, 6, 54, 0.3, '#ef4444', 'screen');
                    if (!lowGfx()) { this.star(pos, 40, '#fecaca', 0.16); this.sparks(pos, '#f87171', 12, 240, 0.3); }
                    break;
                case 'clash':
                    this.star(pos, 190, '#ffffff', 0.34);
                    this.ring(pos, 10, 260, 0.5, '#38bdf8', 'screen');
                    if (!lowGfx()) { this.star(pos, 120, '#7dd3fc', 0.46, 4); this.sparks(pos, '#e0f2fe', 36, 520, 0.6); }
                    break;
                case 'drillstorm': {     // a = reach (px), b = life frames: long black drill bits grow out of the Driller (the wait), fully extend, go soft and flexible, then whip down exactly when the slam lands
                    const R = Math.max(70, (e.a || 200) * 0.9), dur = Math.max(0.8, (e.b || 54) / 60), N = lowGfx() ? 12 : 22, SEG = 9, g = new THREE.Group(); g.position.copy(pos); g.position.z += 6;
                    const blk = new THREE.MeshBasicMaterial({ color: 0x050507, toneMapped: false }), rim = new THREE.MeshBasicMaterial({ color: 0xfbbf24, toneMapped: false, transparent: true, opacity: 0.9 });
                    const BR = 11, TR = 0.8;                                                        // a drill bit: thick at the shoulder, tapering to a needle point
                    if (!this._dsG) { const gg = []; for (let k = 0; k < SEG; k++) gg.push(new THREE.CylinderGeometry(BR + (TR - BR) * (k + 1) / SEG, BR + (TR - BR) * k / SEG, 1, 7)); this._dsG = { geos: gg, thr: new THREE.TorusGeometry(1, 0.16, 3, 9) }; }      // built once, shared by every storm
                    const geos = this._dsG.geos, thr = this._dsG.thr;
                    const ch = [], up = new THREE.Vector3(0, 1, 0), zz = new THREE.Vector3(0, 0, 1);
                    // instanced: 9 draw calls for the bits + 1 for the thread rings instead of ~400 separate meshes
                    const segIM = geos.map(ge => { const im = new THREE.InstancedMesh(ge, blk, N); im.frustumCulled = false; g.add(im); return im; });
                    const thrIM = new THREE.InstancedMesh(thr, rim, N * SEG); thrIM.frustumCulled = false; g.add(thrIM); const dum = new THREE.Object3D();
                    for (let i = 0; i < N; i++) {
                        const y = 1 - (i + 0.5) / N * 2, rr = Math.sqrt(1 - y * y), th = i * 2.399963, d = new THREE.Vector3(Math.cos(th) * rr, y, Math.sin(th) * rr * 0.5).normalize();
                        ch.push({ d, perp: new THREE.Vector3().crossVectors(d, zz).normalize() });
                    }
                    this.scene.add(g); this.ring(pos, 6, R * 0.8, 0.3, '#fbbf24', 'screen');
                    const sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }, pts = Array.from({ length: SEG + 1 }, () => new THREE.Vector3()), a = new THREE.Vector3();
                    this.timed.push({ obj: g, t: 0, dur, step: (u) => {
                        const tt = u * dur, ext = sm(tt / 0.3), soft = sm((tt - 0.3) / 0.2), slam = sm((tt - 0.533) / 0.1), fade = tt > 0.68 ? Math.max(0, 1 - (tt - 0.68) / (dur - 0.68)) : 1;
                        for (let i = 0; i < ch.length; i++) {
                            const c = ch[i];
                            for (let k = 0; k <= SEG; k++) {
                                const f = k / SEG;
                                pts[k].copy(c.d).multiplyScalar(R * 1.15 * ext * f); pts[k].y -= slam * f * f * R * 1.1;
                            }
                            for (let k = 0; k < SEG; k++) {
                                a.subVectors(pts[k + 1], pts[k]); const L = a.length() || 0.01, vis = ext > 0.02;
                                dum.position.copy(pts[k]).addScaledVector(a, 0.5); dum.scale.set(vis ? 1 : 0.0001, vis ? L : 0.0001, vis ? 1 : 0.0001); dum.quaternion.setFromUnitVectors(up, a.normalize()); dum.updateMatrix(); segIM[k].setMatrixAt(i, dum.matrix);
                                dum.quaternion.setFromUnitVectors(zz, a); dum.rotateX(0.5); dum.scale.setScalar(vis ? BR + (TR - BR) * (k + 0.5) / SEG + 0.8 : 0.0001); dum.updateMatrix(); thrIM.setMatrixAt(i * SEG + k, dum.matrix);
                            }
                        }
                        for (const im of segIM) im.instanceMatrix.needsUpdate = true; thrIM.instanceMatrix.needsUpdate = true;
                        g.scale.setScalar(fade > 0.05 ? 1 : 0.001); rim.opacity = 0.9 * fade;
                    }, free: () => { blk.dispose(); rim.dispose(); } });
                    break;
                }
                case 'drillrings': {     // a = angle, b = how far the rings have opened (0..1): hoops along the Driller's finisher drill (drawn every frame, shared geometry)
                    if (!this._rgS) this._rgS = { geo: new THREE.TorusGeometry(1, 0.045, 6, 40), mat: new THREE.MeshBasicMaterial({ color: new THREE.Color('#7dd3fc').multiplyScalar(1.5), transparent: true, opacity: 0.85, blending: ADD, depthWrite: false, toneMapped: false }) };
                    const ang = e.a || 0, k = Math.max(0, Math.min(1, e.b === undefined ? 1 : e.b)), ease = 1 - Math.pow(1 - k, 3), ux = Math.cos(ang), uy = Math.sin(ang);
                    for (let i = 0; i < 6; i++) {
                        const m = new THREE.Mesh(this._rgS.geo, this._rgS.mat), d = (90 + i * 105) * (0.4 + 0.6 * ease), r = (46 + i * 22) * ease + 2;
                        m.position.set(pos.x + ux * d, pos.y - uy * d, pos.z + 12); m.scale.setScalar(r); m.renderOrder = 9;
                        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(ux, -uy, 0).normalize());
                        this.scene.add(m); this.timed.push({ obj: m, t: 0, dur: 0.07, step: () => {} });
                    }
                    break;
                }
                case 'ringbreak': {      // the rings shatter when the drill's run is over
                    const ang = e.a || 0, ux = Math.cos(ang), uy = Math.sin(ang);
                    for (let i = 0; i < 6; i++) { const q = pos.clone(); q.x += ux * (90 + i * 105); q.y -= uy * (90 + i * 105); this.ring(q, 20 + i * 8, 90 + i * 30, 0.45, '#7dd3fc', 'screen'); this.sparks(q, '#bae6fd', 12, 320, 0.5); }
                    break;
                }
                case 'beam': {          // a = length, b = angle (game coords), c = width: a huge sweeping beam of light (Luminent's finisher); drawn every frame, so the box and materials are shared
                    const L = e.a || 800, W = e.c || 60, g = new THREE.Group(); g.position.copy(pos); g.position.z += 8; g.rotation.z = -(e.b || 0); g.renderOrder = 9;
                    if (!this._beamS) this._beamS = { geo: new THREE.BoxGeometry(1, 1, 1), mo: new THREE.MeshBasicMaterial({ color: new THREE.Color('#a855f7').multiplyScalar(1.6), transparent: true, opacity: 0.55, blending: ADD, depthWrite: false, toneMapped: false }), mc: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }) };
                    const B = this._beamS, o = new THREE.Mesh(B.geo, B.mo), c = new THREE.Mesh(B.geo, B.mc); o.position.x = L / 2; c.position.x = L / 2; g.add(o, c); this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur: 0.18, step: (u) => { const k = 1 - u * 0.6; o.scale.set(L, W * k * (0.9 + 0.2 * Math.sin(u * 40)), 8); c.scale.set(L, W * 0.3 * k, 10); } });
                    break;
                }
                case 'gbeam': {         // a = height, b = width: a column of green light erupting from the floor (Driller's ground-down melee); shared box and materials
                    const Hh = e.a || 110, Ww = e.b || 44, g = new THREE.Group(); g.position.copy(pos); g.position.z += 8; g.renderOrder = 9;
                    if (!this._gbS) this._gbS = { geo: new THREE.BoxGeometry(1, 1, 1), mo: new THREE.MeshBasicMaterial({ color: new THREE.Color('#22c55e').multiplyScalar(1.5), transparent: true, opacity: 0.6, blending: ADD, depthWrite: false, toneMapped: false }), mc: new THREE.MeshBasicMaterial({ color: '#dcfce7', transparent: true, opacity: 0.9, blending: ADD, depthWrite: false, toneMapped: false }) };
                    const B = this._gbS, o = new THREE.Mesh(B.geo, B.mo), c = new THREE.Mesh(B.geo, B.mc); o.position.y = Hh / 2; c.position.y = Hh / 2; g.add(o, c); this.scene.add(g);
                    this.ring(pos, 4, Ww * 2.2, 0.25, '#4ade80', 'ground');
                    this.timed.push({ obj: g, t: 0, dur: 0.4, step: (u) => { const up = Math.min(1, u * 4), k = 1 - Math.max(0, (u - 0.3) / 0.7); o.scale.set(Ww * (0.5 + 0.5 * k) * (0.9 + 0.1 * Math.sin(u * 50)), Hh * up, 8); c.scale.set(Ww * 0.3 * k, Hh * up, 10); } });
                    break;
                }
                case 'legcone': {       // a = direction (+1 / -1), b = length, c = angle above the horizontal (default slightly down): a cone of wind spiralling round the kicking leg, wide behind and narrow at the foot (Driller's drop kick); drawn every other frame, so geometry and materials are shared
                    const dirx = (e.a || 1) < 0 ? -1 : 1, L = e.b || 100, g = new THREE.Group(); g.position.copy(pos); g.position.z += 6; { const up = e.c === undefined ? -0.16 : e.c; g.rotation.z = dirx > 0 ? up : Math.PI - up; } g.renderOrder = 9;
                    if (!this._lcS) { const mats = [new THREE.MeshBasicMaterial({ color: new THREE.Color('#bae6fd').multiplyScalar(0.9), transparent: true, opacity: 0.5, blending: ADD, depthWrite: false, toneMapped: false }), new THREE.MeshBasicMaterial({ color: new THREE.Color('#7dd3fc').multiplyScalar(0.8), transparent: true, opacity: 0.4, blending: ADD, depthWrite: false, toneMapped: false })]; this._lcS = { mats, geos: [], cone: new THREE.CylinderGeometry(1, 0.15, 1, 14, 1, true), cm: new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.13, blending: ADD, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }) }; for (let i = 0; i < 6; i++) this._lcS.geos.push(new THREE.TorusGeometry(1, 0.06, 4, 20, 4.4)); }
                    const S = this._lcS, ax = new THREE.Group(); g.add(ax);
                    const cn = new THREE.Mesh(S.cone, S.cm); cn.rotation.z = Math.PI / 2; cn.scale.set(24, L, 24); cn.position.x = L / 2; ax.add(cn);        // the cylinder's axis is y: lay it along x with the wide end at the body
                    cn.rotation.z = -Math.PI / 2;
                    for (let i = 0; i < 6; i++) { const k = i / 5, r = 26 * (1 - k * 0.8) + 3, m = new THREE.Mesh(S.geos[i], S.mats[i % 2]); m.scale.setScalar(r); m.rotation.y = Math.PI / 2; m.rotation.x = i * 1.1; m.position.x = L * (0.08 + 0.84 * k); ax.add(m); }
                    this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur: 0.14, step: (u) => { ax.rotation.x += 0.9; ax.scale.set(1 + u * 0.25, 1 - u * 0.3, 1 - u * 0.3); } });
                    break;
                }
                case 'giantsword': {    // a = scale: a colossal blade falls from the sky and stands in the ground, then fades (Bulwark's finisher)
                    const K = e.a || 1.6, g = new THREE.Group(); g.position.copy(pos); g.position.z += 6; g.scale.setScalar(K); g.renderOrder = 8;
                    const steel = new THREE.MeshBasicMaterial({ color: '#cbd5e1', toneMapped: false, transparent: true }), dark = new THREE.MeshBasicMaterial({ color: '#475569', toneMapped: false, transparent: true }), gold = new THREE.MeshBasicMaterial({ color: '#fbbf24', toneMapped: false, transparent: true });
                    const bl = new THREE.Mesh(new THREE.BoxGeometry(34, 300, 6), steel); bl.position.y = 210; const ed = new THREE.Mesh(new THREE.BoxGeometry(6, 300, 7), dark); ed.position.y = 210;
                    const tp = new THREE.Mesh(new THREE.ConeGeometry(24.5, 62, 4), steel); tp.rotation.z = Math.PI; tp.rotation.y = Math.PI / 4; tp.scale.z = 0.25; tp.position.y = 29;
                    const gd = new THREE.Mesh(new THREE.BoxGeometry(110, 14, 10), gold); gd.position.y = 366; const hl = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 80, 8), dark); hl.position.y = 413; const pm = new THREE.Mesh(new THREE.SphereGeometry(12, 8, 6), gold); pm.position.y = 458;
                    g.add(bl, ed, tp, gd, hl, pm); this.scene.add(g); this.ring(pos, 6, 150 * K, 0.35, '#94a3b8', 'ground');
                    this.timed.push({ obj: g, t: 0, dur: 1.0, step: (u) => { const fall = Math.min(1, u / 0.14); g.position.y = pos.y + (1 - fall * fall) * 900 * K; const f = u > 0.7 ? 1 - (u - 0.7) / 0.3 : 1; for (const m of [steel, dark, gold]) m.opacity = f; }, free: () => { g.traverse(q => { if (q.geometry) q.geometry.dispose(); }); steel.dispose(); dark.dispose(); gold.dispose(); } });
                    break;
                }
                case 'wave': {          // a = signed travel distance, b = life frames: a towering wave rolls across the stage (Tide's finisher)
                    const dist = e.a || 1500, dir = dist < 0 ? -1 : 1, dur = Math.max(0.5, (e.b || 60) / 60), g = new THREE.Group(); g.position.copy(pos); g.position.z += 4; g.renderOrder = 7;
                    const mats = []; for (let i = 0; i < 6; i++) {
                        const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? '#38bdf8' : '#bae6fd').multiplyScalar(1.3), transparent: true, opacity: 0.5, blending: ADD, depthWrite: false, toneMapped: false }); mats.push(m);
                        const t = new THREE.Mesh(new THREE.TorusGeometry(140 - i * 14, 26 - i * 2, 8, 28, Math.PI), m); t.scale.y = 1.7; t.position.z = (i - 2.5) * 30; t.rotation.y = 0; g.add(t);
                    }
                    const body = new THREE.Mesh(new THREE.BoxGeometry(250, 150, 190), new THREE.MeshBasicMaterial({ color: '#0ea5e9', transparent: true, opacity: 0.35, blending: ADD, depthWrite: false, toneMapped: false })); body.position.y = 60; g.add(body); mats.push(body.material);
                    g.scale.set(dir * 1.7, 1.7, 1.7); this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur, step: (u) => { g.position.x = pos.x + dist * u; g.position.y = pos.y + Math.sin(u * 30) * 6; if (u > 0.9) for (const m of mats) m.opacity *= 0.8; if (!lowGfx() && Math.random() < 0.6) this.sparks(new THREE.Vector3(g.position.x + dir * 90, pos.y + 150 * Math.random(), 0), '#e0f2fe', 2, 160, 0.3); }, free: () => { g.traverse(q => { if (q.geometry) q.geometry.dispose(); }); for (const m of mats) m.dispose(); } });
                    break;
                }
                case 'sigil': {         // a = size, b = life frames: a dark mark burns onto the foe (Umbra's finisher)
                    const R = e.a || 50, dur = Math.max(0.4, (e.b || 90) / 60), g = new THREE.Group(); g.position.copy(pos); g.position.z += 9; g.renderOrder = 9;
                    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#8b5cf6').multiplyScalar(1.5), transparent: true, opacity: 0.9, blending: ADD, depthWrite: false, toneMapped: false });
                    const r1 = new THREE.Mesh(new THREE.TorusGeometry(R, 2.2, 4, 36), mat), r2 = new THREE.Mesh(new THREE.TorusGeometry(R * 0.62, 1.6, 4, 6), mat); g.add(r1, r2);
                    for (let i = 0; i < 3; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(R * 2, 1.8, 1), mat); b.rotation.z = i * Math.PI / 3; g.add(b); }
                    this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur, step: (u) => { g.rotation.z = u * 5; g.scale.setScalar(Math.min(1, u * 8) * (1 + 0.08 * Math.sin(u * 40))); mat.opacity = u > 0.85 ? 0.9 * (1 - (u - 0.85) / 0.15) : 0.9; }, free: () => { g.traverse(q => { if (q.geometry) q.geometry.dispose(); }); mat.dispose(); } });
                    break;
                }
                case 'rockspire': {     // a = height, b = width: a jagged spire of rock thrusts out of the ground (Terra's finisher)
                    const H = e.a || 240, W = e.b || 70, g = new THREE.Group(); g.position.copy(pos); g.position.z += 5; g.renderOrder = 7;
                    const m1 = new THREE.MeshBasicMaterial({ color: '#78716c', toneMapped: false, transparent: true }), m2 = new THREE.MeshBasicMaterial({ color: '#a8a29e', toneMapped: false, transparent: true });
                    const c1 = new THREE.Mesh(new THREE.ConeGeometry(W / 2, H, 5), m1); c1.position.y = H / 2; const c2 = new THREE.Mesh(new THREE.ConeGeometry(W / 3, H * 0.7, 4), m2); c2.position.set(W * 0.4, H * 0.35, 4); c2.rotation.z = -0.25;
                    g.add(c1, c2); g.scale.y = 0.01; this.scene.add(g); this.ring(pos, 4, W * 1.6, 0.3, '#a8a29e', 'ground');
                    this.timed.push({ obj: g, t: 0, dur: 0.9, step: (u) => { g.scale.y = u < 0.12 ? Math.max(0.01, u / 0.12) : 1; const f = u > 0.65 ? 1 - (u - 0.65) / 0.35 : 1; m1.opacity = m2.opacity = f; }, free: () => { g.traverse(q => { if (q.geometry) q.geometry.dispose(); }); m1.dispose(); m2.dispose(); } });
                    break;
                }
                case 'card': {          // a,b = target; c = suit*10 + crit (99 = the Joker): a playing card flies in and sticks (Umbra's finisher)
                    const to = new THREE.Vector3(wx(e.a), wy(e.b), 6), suit = Math.floor((+e.c || 0) / 10) % 10, crit = (+e.c || 0) % 10 === 1, joker = +e.c === 99;
                    const g = new THREE.Group(); g.position.copy(pos); g.position.z = 6; g.renderOrder = 9; const K = joker ? 4 : crit ? 1.6 : 1;
                    const face = new THREE.MeshBasicMaterial({ color: joker ? '#fde047' : '#f8fafc', toneMapped: false, side: THREE.DoubleSide }), ink = new THREE.MeshBasicMaterial({ color: joker ? '#7c3aed' : suit % 2 ? '#dc2626' : '#111827', toneMapped: false, side: THREE.DoubleSide });
                    const c1 = new THREE.Mesh(new THREE.PlaneGeometry(22 * K, 32 * K), face), c2 = new THREE.Mesh(new THREE.PlaneGeometry(10 * K, 10 * K), ink); c2.position.z = 0.5; c2.rotation.z = Math.PI / 4; g.add(c1, c2); this.scene.add(g);
                    const from = pos.clone(), spin = (Math.random() - 0.5) * 30;
                    this.timed.push({ obj: g, t: 0, dur: joker ? 0.4 : 0.22, step: (u) => { g.position.lerpVectors(from, to, Math.min(1, u * 1.1)); g.rotation.z = u * spin; g.rotation.y = u * 12; g.scale.setScalar(u > 0.85 ? Math.max(0.01, 1 - (u - 0.85) / 0.15) : 1); }, free: () => { g.traverse(q => { if (q.geometry) q.geometry.dispose(); }); face.dispose(); ink.dispose(); } });
                    break;
                }
                case 'drillball': {      // a = diameter: mini drills burst out of the Driller in a 3D ball (also toward / away from the screen)
                    this.drillBall(pos, e.a || 600, 0.9); this.ring(pos, 10, (e.a || 600) * 0.5, 0.4, '#f59e0b', 'screen'); break;
                }
                case 'drillbit': {       // a = size multiplier, b = angle (rad): a solid silver drill with amber spiral ridges (the Driller's finisher)
                    this.drillBit(pos, e.a || 1, e.b || 0, e.c === 'life' ? 0.5 : 0.07, e.c === 'fin', e.c === 'ghost'); break;
                }
                case 'cross': {          // the finisher crosshair (red)
                    this.ring(pos, 90, 90, 0.07, '#ef4444', 'screen'); this.ring(pos, 56, 56, 0.07, '#ef4444', 'screen'); this.ring(pos, 22, 22, 0.07, '#fecaca', 'screen'); this.star(pos, 150, '#ef4444', 0.07, 4); break;
                }
                case 'orangetrail': {    // a = destination x, b = destination y: the orange streak a teleporting fighter leaves
                    const to = new THREE.Vector3(wx(e.a), wy(e.b), 0);
                    for (let i = 0; i <= 40; i++) { const q = pos.clone().lerp(to, i / 40); this.ring(q, 10, 26, 0.9, i % 2 ? '#fb923c' : '#fde047', 'screen'); if (i % 2) this.sparks(q, '#fb923c', 3, 120, 0.9); }
                    this.ring(pos, 6, 90, 0.3, '#fb923c', 'screen'); this.ring(to, 6, 110, 0.3, '#fde047', 'screen'); break;
                }
                case 'stomp': {          // a = width of the shockwave, b = facing (0 = both ways)
                    const w = e.a || 250, gy0 = String(e.c || '').includes('@') ? pos.y : this.stageTop, g = new THREE.Vector3(pos.x, gy0 + 1, 0), P = pal(e.c);
                    this.ring(g, 6, w * 0.55, 0.38, P[0], 'ground');
                    this.ring(g.clone().setY(gy0 + 2), 4, w * 0.3, 0.3, '#ffffff', 'ground');
                    if (!lowGfx()) {
                    const dirs = e.b ? [e.b] : [-1, 1];
                    for (const d of dirs) {
                        for (let i = 0; i < 8; i++) {
                            const px = g.x + d * (w * 0.5 * (i + 1) / 8) * (e.b ? 1 : 1);
                            this.sparks(new THREE.Vector3(px, gy0 + 4, 0), P[1], 2, 220, 0.35, 'up');
                        }
                    }
                    this.star(g.clone().setY(gy0 + 20), 70, '#ffffff', 0.16);
                    }
                    break;
                }
                case 'blink': {          // a, b = destination
                    const to = new THREE.Vector3(wx(e.a), wy(e.b), 0);
                    if (lowGfx()) { this.ring(pos, 4, 60, 0.3, '#a78bfa', 'screen'); this.ring(to, 4, 74, 0.32, '#c4b5fd', 'screen'); break; }
                    this.star(pos, 70, '#c4b5fd', 0.2, 4);
                    this.ring(pos, 4, 60, 0.3, '#a78bfa', 'screen');
                    this.sparks(pos, '#ddd6fe', 14, 260, 0.3);
                    for (let i = 1; i < 7; i++) this.sparks(pos.clone().lerp(to, i / 7), '#a78bfa', 3, 120, 0.35);
                    this.star(to, 80, '#ffffff', 0.18);
                    this.ring(to, 4, 74, 0.32, '#c4b5fd', 'screen');
                    this.sparks(to, '#ede9fe', 14, 280, 0.32);
                    break;
                }
                case 'zigzag': {         // Volt's lingering lightning trail from pos to (a, b)
                    const to = new THREE.Vector3(wx(e.a), wy(e.b), 0), dir = to.clone().sub(pos), len = dir.length() || 1, nrm = new THREE.Vector3(-dir.y, dir.x, 0).normalize();
                    const n = Math.max(5, Math.round(len / 38)), pts = [];
                    for (let i = 0; i <= n; i++) pts.push(pos.clone().lerp(to, i / n).addScaledVector(nrm, i === 0 || i === n ? 0 : (i % 2 ? 1 : -1) * (16 + Math.random() * 12)));
                    const g = new THREE.Group(), mats = [];
                    for (let i = 0; i < n; i++) for (const [w, col, mul] of [[9, '#2563eb', 1.6], [3.5, '#e0f2fe', 2.4]]) {
                        const a0 = pts[i], b0 = pts[i + 1], seg = b0.clone().sub(a0), m = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(mul), transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
                        const mesh = new THREE.Mesh(new THREE.BoxGeometry(seg.length() + w * 0.6, w, w), m); mesh.position.copy(a0).add(b0).multiplyScalar(0.5); mesh.rotation.z = Math.atan2(seg.y, seg.x); g.add(mesh); mats.push(m);
                    }
                    g.renderOrder = 6; this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur: 0.4, step: (u) => { const fl = 0.65 + 0.35 * Math.random(); for (const m of mats) m.opacity = (u < 0.7 ? 1 : 1 - (u - 0.7) / 0.3) * fl; }, free: () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } });
                    if (!lowGfx()) for (let i = 0; i <= n; i++) this.sparks(pts[i], '#93c5fd', 3, 160, 0.4);
                    break;
                }
                case 'spiral':
                    this.ring(pos, 10, 90, 0.26, '#8b5cf6', 'screen');
                    if (!lowGfx()) this.sparks(pos, '#c4b5fd', 8, 240, 0.3);
                    break;
                case 'core':             // cast flash. a = charge
                    this.star(pos, 50 + 60 * e.a, '#e9d5ff', 0.18);
                    this.ring(pos, 6, 70 + 80 * e.a, 0.3, '#a78bfa', 'screen');
                    break;
                case 'explosion': {      // a = radius, b = charge
                    const R = e.a || 100, P = pal(e.c);
                    this.star(pos, R * 1.5, '#ffffff', 0.3);
                    this.ring(pos, 10, R * 1.15, 0.45, P[0], 'screen');
                    if (!lowGfx()) { this.star(pos, R * 1.1, P[0], 0.42, 4); this.ring(pos, 6, R * 0.7, 0.3, '#ffffff', 'screen'); this.sparks(pos, P[1], 18 + Math.floor(26 * e.b), 300 + R * 3, 0.55); }
                    break;
                }
                case 'pillar': {         // a = width, b = height, c = style (a trailing ! = the eruption itself; without it only the warning swell)
                    const P = pal(e.c), big = String(e.c || '').includes('!'), w = Math.max(40, e.a || 100), h = Math.max(60, e.b || 200);
                    const gy0 = String(e.c || '').includes('@') ? pos.y : this.stageTop;      // '@' = erupts from the event's own height (e.g. under an airborne fighter), not the stage top
                    const g = new THREE.Vector3(pos.x, gy0 + 1, 0);
                    const mk = (col, rad, op) => new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.25, 1, 20, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2), transparent: true, opacity: op, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }));
                    const outer = mk(P[0], w / 2, 0.8), inner = mk(P[1], w / 4, 0.95);
                    outer.renderOrder = inner.renderOrder = 6;
                    this.scene.add(outer, inner);
                    const H = big ? h : h * 0.5, dur = big ? 0.6 : 0.35;
                    this.timed.push({ obj: outer, t: 0, dur, step: (u) => {
                        const rise = big ? Math.min(1, u / 0.18) : u, fade = big ? 1 - Math.pow(Math.max(0, (u - 0.25) / 0.75), 1.5) : 1 - u;
                        const hh = Math.max(1, H * (0.08 + 0.92 * rise));
                        outer.scale.set(1 - u * 0.4, hh, 1 - u * 0.4); inner.scale.set(1 - u * 0.7, hh * 0.9, 1 - u * 0.7);
                        outer.position.set(g.x, g.y + hh / 2, 0); inner.position.set(g.x, g.y + hh * 0.45, 0);
                        outer.material.opacity = 0.8 * fade; inner.material.opacity = 0.95 * fade;
                    }, free: () => { this.scene.remove(inner); inner.geometry.dispose(); inner.material.dispose(); outer.geometry.dispose(); outer.material.dispose(); } });
                    this.ring(g, 6, w * 0.9, 0.4, P[0], 'ground');
                    if (big) {
                        this.ring(g.clone().setY(gy0 + 2), 4, w * 1.5, 0.5, P[1], 'ground');
                        for (let i = 0; i < 4; i++) this.sparks(new THREE.Vector3(g.x + (Math.random() - 0.5) * w, g.y + 6, 0), P[i % 2], 7, 300 + h, 0.7, 'up');
                        this.star(g.clone().setY(gy0 + 30), w * 0.9, '#ffffff', 0.2);
                    }
                    break;
                }
                case 'quake': {          // heavy ground slam: cracks racing outward + dust
                    const P = pal(e.c), w = e.a || 300, y = (String(e.c || '').includes('@') ? pos.y : this.stageTop) + 2;
                    this.ring(new THREE.Vector3(pos.x, y, 0), 10, w * 1.3, 0.6, P[0], 'ground');
                    for (const d of [-1, 1]) for (let k = 0; k < 3; k++) {
                        const pts = []; let x = pos.x, z = 0; const len = w * (0.6 + Math.random() * 0.7), dz = (Math.random() - 0.5) * 1.4;
                        for (let i = 0; i <= 10; i++) { pts.push(new THREE.Vector3(x, y, z)); x += d * len / 10; z += dz * 6 + (Math.random() - 0.5) * 16; }
                        const geo = new THREE.BufferGeometry().setFromPoints(pts);
                        const mat = new THREE.LineBasicMaterial({ color: new THREE.Color(P[1]).multiplyScalar(1.6), transparent: true, opacity: 1, toneMapped: false });
                        const line = new THREE.Line(geo, mat); line.renderOrder = 5; this.scene.add(line);
                        this.timed.push({ obj: line, t: 0, dur: 0.9, step: (u) => { mat.opacity = 1 - u * u; }, free: () => { geo.dispose(); mat.dispose(); } });
                    }
                    if (!lowGfx()) for (let i = 0; i < 14; i++) this.sparks(new THREE.Vector3(pos.x + (Math.random() - 0.5) * w * 1.2, y + 4, (Math.random() - 0.5) * 80), '#a8a29e', 2, 140, 0.8, 'up');
                    break;
                }
                case 'gale': {           // a = angle, b = frames, c = width: a pale oval of wind with streaks flying along the angle
                    const W = e.c || 1400, ax = Math.cos(e.a || 0), ay = Math.sin(e.a || 0), g = new THREE.Group();
                    const body = new THREE.Mesh(new THREE.CircleGeometry(0.5, 32), new THREE.MeshBasicMaterial({ color: 0xcdeeff, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false })); body.scale.set(W, W * 0.64, 1); g.add(body);
                    const st = []; for (let j = 0; j < (lowGfx() ? 8 : 16); j++) { const m = new THREE.Mesh(new THREE.BoxGeometry(150, 5, 4), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false })); m.rotation.z = e.a || 0; g.add(m); st.push(m); }
                    g.position.set(pos.x, pos.y, 20); g.renderOrder = 4; this.scene.add(g);
                    this.timed.push({ obj: g, t: 0, dur: (e.b || 60) / 60, step: (u) => {
                        const k = Math.min(1, u * 7, (1 - u) * 7); body.material.opacity = 0.16 * k;
                        st.forEach((m, j) => { const f = (j * 0.137 + u * 2.1) % 1, v = ((j * 0.61) % 1) - 0.5, al = (f - 0.5) * W, ac = v * W * 0.55; m.position.set(ax * al - ay * ac, ay * al + ax * ac, 0); m.material.opacity = 0.7 * k; });
                    }, free: () => { this.scene.remove(g); body.geometry.dispose(); body.material.dispose(); st.forEach(m => { m.geometry.dispose(); m.material.dispose(); }); } });
                    break;
                }
                case 'crusher': {        // a = width, b = 0 warning strip / 1 the slam. A giant metal block drops onto the surface at pos
                    const w = Math.max(120, e.a || 300), y0 = pos.y + 2;
                    if (!e.b) {
                        const strip = new THREE.Mesh(new THREE.BoxGeometry(w, 4, 120), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.35, 0.2), transparent: true, opacity: 0.8, toneMapped: false, depthWrite: false }));
                        strip.position.set(pos.x, y0, 0); strip.renderOrder = 6; this.scene.add(strip);
                        this.timed.push({ obj: strip, t: 0, dur: 1.2, step: (u) => { strip.material.opacity = 0.25 + 0.6 * Math.abs(Math.sin(u * 14 * (0.6 + u))); strip.scale.x = 1 + 0.06 * Math.sin(u * 30); }, free: () => { this.scene.remove(strip); strip.geometry.dispose(); strip.material.dispose(); } });
                        break;
                    }
                    const H = e.c || 760, g = new THREE.Group();                         // cheap: unlit materials, no shadows, three meshes
                    const body = new THREE.Mesh(new THREE.BoxGeometry(w, H, 200), new THREE.MeshBasicMaterial({ color: 0x4b5060 }));
                    const lip = new THREE.Mesh(new THREE.BoxGeometry(w + 24, 32, 210), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.1, 0.3), toneMapped: false }));
                    lip.position.y = -H / 2 + 16;
                    const rib = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, H * 0.8, 206), new THREE.MeshBasicMaterial({ color: 0x2c303b }));
                    g.add(body, rib, lip);
                    this.scene.add(g);
                    const hover = 2200, hold = 0.75;
                    this.timed.push({ obj: g, t: 0, dur: 0.1 + hold + 0.5, step: (u) => {
                        const T = 0.1 + hold + 0.5, t = u * T; let h;
                        if (t < 0.1) { const k = t / 0.1; h = hover * (1 - k * k); } else if (t < 0.1 + hold) h = 0; else { const k = (t - 0.1 - hold) / 0.5; h = hover * k * k * (3 - 2 * k); }
                        g.position.set(pos.x, y0 + H / 2 + h, 0);
                    }, free: () => { this.scene.remove(g); g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } });
                    this.ring(new THREE.Vector3(pos.x, y0, 0), 10, w * 1.4, 0.5, '#fbbf24', 'ground');
                    break;
                }
                case 'gust': {           // wind ring; b = 1 means it pulls inward
                    const P = pal(e.c), R = e.a || 120;
                    if (e.b) { this.ring(pos, R * 1.1, 10, 0.4, P[0], 'screen'); this.ring(pos, R * 0.7, 6, 0.32, P[1], 'screen'); }
                    else { this.ring(pos, 10, R, 0.4, P[0], 'screen'); if (!lowGfx()) { this.ring(pos, 6, R * 0.6, 0.3, P[1], 'screen'); this.sparks(pos, P[1], 14, R * 2, 0.45); } }
                    break;
                }
                case 'whirlpool': {       // lasting water spiral on the ground; a = radius, b = life frames
                    const P = pal(e.c || 'water');
                    const R = Math.max(40, e.a || 120);
                    const dur = Math.min(12, Math.max(0.35, (e.b || 60) / 60));
                    const g = new THREE.Group();
                    g.position.copy(pos);
                    g.position.y = this.stageTop + 2;
                    // stacked spinning rings (looks like a whirlpool funnel)
                    const rings = [];
                    for (let i = 0; i < 5; i++) {
                        const rr = R * (1 - i * 0.14);
                        const tor = new THREE.Mesh(
                            new THREE.TorusGeometry(rr * 0.55, Math.max(2.5, rr * 0.04), 8, 36),
                            new THREE.MeshBasicMaterial({ color: new THREE.Color(i % 2 ? P[1] : P[0]).multiplyScalar(0.95), transparent: true, opacity: 0.7 - i * 0.08, blending: ADD, depthWrite: false, toneMapped: false })
                        );
                        tor.rotation.x = Math.PI / 2;
                        tor.position.y = 4 + i * 5;
                        g.add(tor); rings.push(tor);
                    }
                    // inner dark core disc
                    const core = new THREE.Mesh(
                        new THREE.CircleGeometry(R * 0.22, 24),
                        new THREE.MeshBasicMaterial({ color: 0x0c4a6e, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
                    );
                    core.rotation.x = -Math.PI / 2; core.position.y = 1; g.add(core);
                    // water spray column
                    const spray = new THREE.Mesh(
                        new THREE.CylinderGeometry(R * 0.08, R * 0.35, 18, 12, 1, true),
                        new THREE.MeshBasicMaterial({ color: new THREE.Color(P[1]).multiplyScalar(1.8), transparent: true, opacity: 0.35, blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })
                    );
                    spray.position.y = 12; g.add(spray);
                    this.scene.add(g);
                    const ent = {
                        obj: g, t: 0, dur,
                        step: (u) => {
                            const spin = ent.t * 6.28; if (g.userData.px !== undefined) g.position.x += (g.userData.px - g.position.x) * 0.5; const rem = ent.dur - ent.t; g.scale.setScalar(rem < 0.3 ? Math.max(0.01, rem / 0.3) : 1);
                            rings.forEach((r, i) => {
                                r.rotation.z = spin * (1 + i * 0.15) * (i % 2 ? -1 : 1);
                                r.material.opacity = (0.7 - i * 0.08) * (1 - u * 0.5);
                                const pulse = 1 + Math.sin(u * 20 + i) * 0.04;
                                r.scale.set(pulse, pulse, pulse);
                            });
                            core.material.opacity = 0.55 * (1 - u * 0.4);
                            spray.rotation.y = -spin * 1.4;
                            spray.material.opacity = 0.35 * (1 - u * 0.3);
                            g.position.y = this.stageTop + 2 + Math.sin(u * 12) * 1.5;
                        },
                    };
                    this.timed.push(ent);
                    if (this._poolId) { (this._byId || (this._byId = new Map())).set('pl' + this._poolId, ent); this._poolId = 0; }
                    this.sparks(pos, P[1], 10, R * 1.2, 0.4);
                    break;
                }
                case 'killcam': {         // a = attacker index, b = victim index: black, red and blue sparks around the victim for the slow-motion moment
                    const colors = ['#312e81', '#ef4444', '#38bdf8'], vid = e.b;
                    const sp = this.sparks, self = this;
                    const ent = { obj: new THREE.Object3D(), t: 0, dur: 1.2, k: 0, step: () => {
                        const f = fighters[vid]; if (!f) return;
                        ent.k++;
                        if (ent.k % 2 === 0) for (const c of colors) self.sparks(new THREE.Vector3(wx(f.x), wy(f.y), 0), c, 5, 110, 0.5);
                    }, free: () => {} };
                    this.scene.add(ent.obj); this.timed.push(ent);
                    this.sparks(pos, '#38bdf8', 26, 200, 0.7);
                    break;
                }
                case 'pool': {            // Tide's whirlpool as ONE object that can be moved: a = radius, b = max life frames, c = id
                    this._poolId = e.c; fxEvents.push({ type: 'whirlpool', x: e.x, y: e.y, a: e.a, b: e.b, c: 'water' }); break;
                }
                case 'meteor': {          // a falling magma ball (Ember's fireball look): a, b = velocity per frame (game units), c = id
                    const mt = magmaTextures(), g = new THREE.Group(), R = 44;
                    const rock = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 28), new THREE.MeshStandardMaterial({ color: 0xffffff, map: mt.color, bumpMap: mt.height, bumpScale: 5, roughness: 0.92, metalness: 0.05, emissive: 0xffffff, emissiveMap: mt.glow, emissiveIntensity: 1.8 }));
                    const glow = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fb923c').multiplyScalar(1.8), transparent: true, opacity: 0.4, blending: ADD, depthWrite: false, toneMapped: false }));
                    glow.scale.setScalar(1.25); g.add(rock, glow); g.scale.setScalar(R); g.position.copy(pos); g.renderOrder = 6; this.scene.add(g);
                    const vx = (e.a || 8) * 60, vy = -(e.b || 11) * 60;
                    const ent = { obj: g, t: 0, dur: 8, step: () => {
                        const dt = ent.t - (ent._l || 0); ent._l = ent.t;
                        g.position.x += vx * dt; g.position.y += vy * dt; rock.rotation.x += dt * 4; rock.rotation.y += dt * 3;
                        if (Math.random() < 0.8) this.spray(g.position.clone(), Math.atan2(-vy, -vx), Math.random() < 0.5 ? '#fb923c' : '#fde047', 1, 260, 0.16, 0.35);
                        if (Math.random() < 0.4) this.sparks(g.position.clone(), '#fef3c7', 1, 120, 0.3);
                    }, free: () => { rock.geometry.dispose(); rock.material.dispose(); glow.geometry.dispose(); glow.material.dispose(); } };
                    this.timed.push(ent); (this._byId || (this._byId = new Map())).set('mt' + e.c, ent);
                    break;
                }
                case 'meteorend': { const en = this._byId && this._byId.get('mt' + e.c); if (en) en.dur = en.t; break; }
                case 'poolmove': { const en = this._byId && this._byId.get('pl' + e.c); if (en) en.obj.userData.px = pos.x; break; }
                case 'poolend': { const en = this._byId && this._byId.get('pl' + e.c); if (en) en.dur = Math.min(en.dur, en.t + 0.3); break; }
                case 'twister': case 'rtwister': case 'ktwister': case 'gtwister': {         // Zephyr's Roaming Twister: a = +/- radius (sign = travel direction), b = life frames, c = id. A visible spinning funnel with debris.
                    const kt = e.type === 'ktwister', gold = e.type === 'gtwister', red = e.type !== 'twister', dirx = (e.a || 1) < 0 ? -1 : 1, R = Math.max(50, Math.abs(e.a || 100)), H = gold ? 44 : red ? 170 : 300, dur = Math.max(0.3, (e.b || 150) / 60);
                    const g = new THREE.Group(); g.position.copy(pos); if (kt) g.rotation.z = -dirx * Math.PI / 4;       // Ember's spin kick: the twister is tilted 45 degrees toward his back and follows him
                    const rings = [], N = kt && lowGfx() ? 8 : 16;
                    for (let i = 0; i < N; i++) {
                        const k = i / (N - 1), rr = R * (0.22 + 0.9 * k);
                        const m = new THREE.Mesh(new THREE.TorusGeometry(rr, Math.max(2, 3 + k * 3), 6, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(gold ? (i % 2 ? '#fbbf24' : '#fde68a') : red ? (i % 2 ? '#ea580c' : '#b91c1c') : (i % 2 ? '#e0f2fe' : '#bae6fd')).multiplyScalar(red ? 1.1 : 1.5), transparent: true, opacity: 0.8 - k * 0.3, blending: ADD, depthWrite: false, toneMapped: false }));
                        m.rotation.x = Math.PI / 2; m.position.y = 6 + k * H; g.add(m); rings.push({ m, rr, k });
                    }
                    const cone = new THREE.Mesh(new THREE.CylinderGeometry(R * 1.12, R * 0.22, H, 20, 1, true), new THREE.MeshBasicMaterial({ color: gold ? 0xfbbf24 : red ? 0xff3b1a : 0xcfeaff, transparent: true, opacity: 0.16, blending: ADD, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
                    cone.position.y = H / 2 + 6; g.add(cone);
                    const deb = [];                                              // flying debris orbiting up the funnel
                    for (let i = 0; i < (kt && lowGfx() ? 7 : 22); i++) { const d = new THREE.Mesh(new THREE.BoxGeometry(7, 7, 7), new THREE.MeshBasicMaterial({ color: i % 3 ? (red ? 0xfb923c : 0xe0f2fe) : (red ? 0x7f1d1d : 0x94a3b8), toneMapped: false })); g.add(d); deb.push({ d, ph: Math.random() * 6.28, k: Math.random(), sp: 1.5 + Math.random() * 2 }); }
                    this.scene.add(g);
                    const ent = { obj: g, t: 0, dur, id: e.c, step: (u) => {
                        const tt = ent.t;
                        g.position.x = pos.x + (red ? 0 : dirx * 5.2 * 60 * tt);
                        if (kt) { const ff = fighters[e.c]; if (ff) g.position.set(wx(ff.x), wy(ff.y + (ff.height || 68) / 2), 0); }
                        rings.forEach((r, i) => { r.m.rotation.z = tt * (6 + r.k * 5) * (i % 2 ? -1 : 1); r.m.position.x = Math.sin(tt * 5 + i) * 6 * r.k; r.m.position.z = Math.cos(tt * 5 + i) * 6 * r.k; });
                        cone.rotation.y = tt * 7;
                        for (const q of deb) { const a = q.ph + tt * q.sp * 3, rr = R * (0.25 + 0.85 * q.k) * 1.05; q.d.position.set(Math.cos(a) * rr, 6 + q.k * H + Math.sin(tt * 4 + q.ph) * 12, Math.sin(a) * rr * 0.6); q.d.rotation.set(a, a * 1.3, 0); }
                        if (ent.dur - ent.t < 0.25) { const f = Math.max(0, (ent.dur - ent.t) / 0.25); g.scale.set(f, 1, f); }
                    }, free: () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } };
                    (this._byId || (this._byId = new Map())).set('tw' + (kt ? 'k' : red ? 'r' : '') + e.c, ent);
                    this.timed.push(ent);
                    this.sparks(pos, red ? '#fb923c' : '#e0f2fe', 12, R * 1.3, 0.5);
                    break;
                }
                case 'lspiral': {          // Luminent's glowing spiral (a = -1 up / 1 down / 0 flat spin, b = life frames, c = colour): two strands wound round the move
                    const dir = e.a || 0, dur = Math.max(0.2, (e.b || 22) / 60), col = new THREE.Color(typeof e.c === 'string' ? e.c : '#ffffff'), Ht = dir ? 130 : 0, N = dir ? 40 : 48, g = new THREE.Group(); g.position.copy(pos);
                    const mats = [], strands = [];
                    for (let s2 = 0; s2 < 2; s2++) {
                        const pts = []; for (let i = 0; i < N; i++) { const k = i / (N - 1), a = k * Math.PI * (dir ? 6 : 2) + s2 * Math.PI, r = dir ? 20 + 8 * Math.sin(k * Math.PI) : 70 + 30 * k; pts.push(new THREE.Vector3(dir ? Math.cos(a) * r * 0.5 : Math.cos(a) * r, dir ? (dir < 0 ? 1 : -1) * k * Ht : 0, dir ? Math.sin(a) * r : Math.sin(a) * r * 0.35)); }
                        const mt = new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(s2 ? 1 : 1.4), transparent: true, opacity: 0.95, blending: ADD, depthWrite: false, toneMapped: false }); mats.push(mt);
                        const ln = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mt); g.add(ln); strands.push(ln);
                        const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), N, 1.6, 5, false), new THREE.MeshBasicMaterial({ color: col.clone().multiplyScalar(1.3), transparent: true, opacity: 0.55, blending: ADD, depthWrite: false, toneMapped: false })); g.add(tube); mats.push(tube.material); strands.push(tube);
                    }
                    this.scene.add(g);
                    const ent = { obj: g, t: 0, dur, step: () => { const u = ent.t / dur; g.rotation.y = ent.t * 14 * (dir || 1); if (dir) g.position.y = pos.y - dir * 0 + (dir < 0 ? 1 : -1) * 0; g.scale.y = 0.4 + 0.6 * Math.min(1, u * 3); for (const m of mats) m.opacity = (m.blending === ADD && m.depthWrite === false ? 1 : 1) * Math.max(0, 1 - u) * 0.9; },
                        free: () => { g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); } };
                    this.timed.push(ent);
                    break;
                }
                case 'twisterend': { const en = this._byId && this._byId.get('tw' + e.c); if (en) en.dur = Math.min(en.dur, en.t + 0.25); break; }
                case 'helix': {           // Zephyr's wind current (omnidirectional): see below. Two intertwined strands like a DNA helix.
                    const len = Math.abs(e.b || 560), dirx = 1, dur = 5, RAD = 62, N = 54;      // a = aim angle (sim rad, y down), b = length, c = id: the tube points through the aim pip
                    const g = new THREE.Group(); g.position.copy(pos); g.rotation.z = -(e.a || 0);
                    const sg = new THREE.SphereGeometry(5.2, 8, 6), mA = new THREE.MeshBasicMaterial({ color: new THREE.Color('#e0f2fe').multiplyScalar(1.6), transparent: true, opacity: 0.95, blending: ADD, depthWrite: false, toneMapped: false }), mB = new THREE.MeshBasicMaterial({ color: new THREE.Color('#86efac').multiplyScalar(1.6), transparent: true, opacity: 0.95, blending: ADD, depthWrite: false, toneMapped: false });
                    const A = [], B = [], rungs = [];
                    for (let i = 0; i < N; i++) { const a = new THREE.Mesh(sg, mA), b = new THREE.Mesh(sg, mB); g.add(a, b); A.push(a); B.push(b); }
                    const rg = new THREE.CylinderGeometry(1.2, 1.2, 1, 5), rm = new THREE.MeshBasicMaterial({ color: 0xbae6fd, transparent: true, opacity: 0.4, blending: ADD, depthWrite: false, toneMapped: false });
                    for (let i = 0; i < N; i += 3) { const r = new THREE.Mesh(rg, rm); g.add(r); rungs.push(r); }
                    const tube = new THREE.Mesh(new THREE.CylinderGeometry(RAD, RAD, len, 16, 1, true), new THREE.MeshBasicMaterial({ color: 0xcffafe, transparent: true, opacity: 0.07, blending: ADD, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
                    tube.rotation.z = Math.PI / 2; tube.position.x = dirx * len / 2; g.add(tube);
                    this.scene.add(g);
                    const ent = { obj: g, t: 0, dur, id: e.c, step: (u) => {
                        const tt = ent.t, fade = Math.min(1, Math.max(0, (ent.dur - ent.t) / 0.3), ent.t / 0.15 + 0.2);
                        for (let i = 0; i < N; i++) {
                            const k = i / (N - 1), x = dirx * k * len, ph = k * Math.PI * 9 - tt * 9, y = Math.sin(ph) * RAD, z = Math.cos(ph) * RAD * 0.8;
                            A[i].position.set(x, y, z); B[i].position.set(x, -y, -z);
                            if (i % 3 === 0) { const r = rungs[i / 3]; r.position.set(x, 0, 0); r.rotation.set(0, 0, 0); const ang = Math.atan2(2 * y, 2 * z); r.rotation.x = ang; r.scale.set(1, Math.hypot(y, z) * 1.95, 1); r.rotation.x = Math.PI / 2 - Math.atan2(z, y) + Math.PI / 2; r.rotation.z = 0; r.rotation.x = -Math.atan2(y, z) ; }
                        }
                        mA.opacity = mB.opacity = 0.95 * fade; rm.opacity = 0.4 * fade; tube.material.opacity = 0.07 * fade;
                    }, free: () => { sg.dispose(); rg.dispose(); mA.dispose(); mB.dispose(); rm.dispose(); tube.geometry.dispose(); tube.material.dispose(); } };
                    (this._byId || (this._byId = new Map())).set('hx' + e.c, ent);
                    this.timed.push(ent);
                    break;
                }
                case 'helixend': { const en = this._byId && this._byId.get('hx' + e.c); if (en) en.dur = Math.min(en.dur, en.t + 0.3); break; }
                case 'trail': {          // a = travel angle (sim), b = 1 for a dash streak
                    if (lowGfx()) break;
                    const P = pal(e.c), wa = -(e.a || 0);
                    this.spray(pos, wa + Math.PI, P[Math.random() < 0.5 ? 0 : 1], e.b ? 3 : 4, 160, 0.5, 0.3);
                    this.star(pos, e.b ? 40 : 52, P[1], 0.12, 4);
                    break;
                }
                case 'flame': {          // a = aim angle (sim rad), b = +/- length (positive = final burst)
                    // Legacy fallback: if |a| is large it was the old signed-length encoding
                    let ang, L, last;
                    if (Math.abs(e.a) > 6.5) {           // old format: a = signed length, b = 1 on final
                        L = Math.abs(e.a || 200); ang = (e.a || 1) < 0 ? Math.PI : 0; last = !!e.b;
                    } else {
                        ang = e.a || 0; L = Math.abs(e.b || 200); last = (e.b || 0) > 0;
                    }
                    const dirx = Math.cos(ang), diry = Math.sin(ang);   // sim space (y down)
                    const wa = -ang;                                   // three.js (y up)
                    for (let i = 0; i < 4; i++) {
                        const t = 0.2 + 0.7 * Math.random();
                        const p = pos.clone();
                        p.x += dirx * L * t;
                        p.y -= diry * L * t;                           // flip sim y -> three y
                        p.y += (Math.random() - 0.5) * 40;
                        this.spray(p, wa + 0.2, i % 2 ? '#fb923c' : '#fde047', 3, 140 + L, 0.6, 0.35);
                        this.star(p, 26 + Math.random() * 26, i % 2 ? '#fb923c' : '#fef08a', 0.16, 4);
                    }
                    if (last) {
                        const p = pos.clone();
                        p.x += dirx * L * 0.85;
                        p.y -= diry * L * 0.85;
                        this.star(p, 130, '#fb923c', 0.28);
                        this.ring(p, 10, 110, 0.35, '#fde047', 'screen');
                    }
                    break;
                }
                case 'drop': {           // a = fall frames, b = landing y (sim), c = 'sword' | 'rock'
                    const dur = Math.max(0.1, (e.a || 16) / 60), land = wy(e.b), isRock = e.c === 'rock';
                    let obj;
                    if (isRock) {
                        obj = new THREE.Mesh(new THREE.DodecahedronGeometry(46, 0), new THREE.MeshStandardMaterial({ color: 0x78716c, flatShading: true, roughness: 1, emissive: 0x3b3531, emissiveIntensity: 0.9 }));
                    } else {
                        obj = buildSword(); obj.rotation.z = (Math.random() - 0.5) * 0.25;
                    }
                    obj.position.set(pos.x, pos.y, 4); obj.renderOrder = 6; this.scene.add(obj);
                    const y0 = pos.y, y1 = land + (isRock ? 40 : 70);
                    this.timed.push({ obj, t: 0, dur, step: (u) => { obj.position.y = y0 + (y1 - y0) * u * u; if (isRock) { obj.rotation.x += 0.2; obj.rotation.y += 0.15; } },
                        free: () => { obj.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); } });
                    break;
                }
                case 'swordfly': {       // Bulwark's Up-F sword after he lets go: keeps rising (slowing), then falls like a Shield Rush sword. a = total frames, b = landing y (sim), c = rise frames
                    const F = Math.max(2, e.a || 30), N = e.c || 16, v0 = 12.15, g = 0.9, land = wy(e.b);
                    const obj = buildSword(); obj.scale.setScalar(1.5); obj.position.set(pos.x, pos.y, 4); obj.rotation.z = Math.PI; obj.renderOrder = 6; this.scene.add(obj);
                    const yAt = (f) => f <= N ? (v0 * f - v0 * f * f / (2 * N)) : (v0 * N / 2 - 0.5 * g * (f - N) * (f - N));           // up is positive here (world y is up)
                    this.timed.push({ obj, t: 0, dur: F / 60, step: (u) => { const f = u * F; obj.position.y = pos.y + yAt(f); obj.rotation.z = f <= N ? Math.PI : Math.max(0, Math.PI * (1 - (f - N) / 6)); },
                        free: () => { obj.traverse((m) => { if (m.geometry) m.geometry.dispose(); }); } });
                    break;
                }
                case 'ember': {          // a = side the fire trails to (sign), b = charge: a short-lived flame left on the ground
                    if (lowGfx()) break;
                    const cc = e.b || 0, size = 22 + 16 * cc;
                    const m = new THREE.Mesh(new THREE.ConeGeometry(size * 0.55, size * 2, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fb923c').multiplyScalar(1.8), transparent: true, opacity: 0.9, blending: ADD, depthWrite: false, toneMapped: false }));
                    m.position.set(pos.x, pos.y + size * 0.8, 1); m.renderOrder = 5; this.scene.add(m);
                    const m2 = new THREE.Mesh(new THREE.ConeGeometry(size * 0.3, size * 1.3, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde047').multiplyScalar(2), transparent: true, opacity: 0.9, blending: ADD, depthWrite: false, toneMapped: false }));
                    m2.position.set(pos.x, pos.y + size * 0.55, 1.5); m2.renderOrder = 5; this.scene.add(m2);
                    for (const [mm, base] of [[m, size * 0.8], [m2, size * 0.55]]) this.timed.push({ obj: mm, t: 0, dur: 0.5, step: (u) => { const k = 1 - u; mm.scale.set(Math.max(0.05, k), Math.max(0.05, k * (1 + 0.4 * Math.sin(u * 30))), Math.max(0.05, k)); mm.position.y = pos.y + base * k; mm.material.opacity = 0.9 * k; }, free: () => { mm.geometry.dispose(); mm.material.dispose(); } });
                    break;
                }
                case 'rocket': {
                    const P = pal(e.c);
                    this.ring(pos, 6, 90, 0.35, P[0], 'screen'); this.star(pos, 110, P[1], 0.22); if (!lowGfx()) this.sparks(pos, P[1], 20, 380, 0.5);
                    break;
                }
                case 'counter':
                    this.ring(pos, 8, 80, 0.3, '#f472b6', 'screen');
                    if (!lowGfx()) { this.star(pos, 70, '#ffffff', 0.15, 4); this.sparks(pos, '#f9a8d4', 12, 260, 0.3); }
                    break;
                case 'kick':             // knocked off a ledge. a = side
                    this.ring(pos, 6, 60, 0.3, '#f59e0b', 'screen');
                    if (!lowGfx()) this.sparks(pos, '#fbbf24', 14, 260, 0.35);
                    break;
                case 'heal':
                    this.ring(pos, 10, 90, 0.5, '#4ade80', 'screen');
                    if (!lowGfx()) this.sparks(pos, '#86efac', 14, 200, 0.7, 'up');
                    break;
                case 'pickup':
                    this.ring(pos, 6, 54, 0.35, '#fde68a', 'screen');
                    if (!lowGfx()) this.sparks(pos, '#ffffff', 8, 180, 0.35);
                    break;
                case 'burn':
                    if (e.c === 'blood') {
                        this.balls(pos, '#7f1d1d', lowGfx() ? 3 : 8, 70, 0.85);
                        if (!lowGfx()) this.balls(pos, '#450a0a', 5, 40, 1.05);
                        break;
                    }
                    this.star(pos, 60, '#fb923c', 0.2, 4);
                    if (!lowGfx()) this.sparks(pos, '#f97316', 12, 260, 0.5, 'up');
                    break;
                case 'bubble':             // a = radius
                    this.ring(pos, 20, e.a || 760, 0.8, '#38bdf8', 'screen');
                    this.star(pos, 140, '#bae6fd', 0.3, 4);
                    break;
                case 'ko':
                    this.star(pos, 260, '#ffffff', 0.45);
                    this.ring(pos, 10, 380, 0.7, '#f87171', 'screen');
                    if (!lowGfx()) { this.sparks(pos, '#fbbf24', 40, 600, 0.8); this.sparks(pos, '#ffffff', 24, 800, 0.6); }
                    break;
            }
        }
        queue.length = 0;
    }

    #paintOrb(g, r, color, strength) {
        const u = g.userData;
        const c = this.color(color);
        u.core.material.color.set('#ffffff').lerp(c, 0.25).multiplyScalar(1.8 * strength);
        u.mid.material.color.copy(c).multiplyScalar(2.2 * strength);
        u.halo.material.color.copy(c).multiplyScalar(1.6 * strength);
        g.scale.setScalar(Math.max(1, r));
    }

    /** Ember cluster sparkles riding the kill barrier (blast zones) all match; it closes in during sudden death */
    suddenWall(dt) {
        const mesh = this.sdMesh;
        if (!mesh) return;
        if (!S.gameState || S.gameState === 'start') { if (mesh.count) mesh.count = 0; if (this.sdLine) this.sdLine.visible = false; return; }   // the kill barrier is outlined in every match, not just sudden death
        const bz = BLAST_ZONES;
        const segs = [
            [bz.left, bz.top, bz.right, bz.top],
            [bz.right, bz.top, bz.right, bz.bottom],
            [bz.right, bz.bottom, bz.left, bz.bottom],
            [bz.left, bz.bottom, bz.left, bz.top],
        ];
        const lens = segs.map(s => Math.hypot(s[2] - s[0], s[3] - s[1]));
        const per = lens.reduce((a, b) => a + b, 0) || 1;
        this.sdPhase = (this.sdPhase + dt * 140) % per;
        const M = this.tmpM, Q = this.tmpQ, Sc = this.tmpS, C = this.tmpC, V = this.tmpV;
        const cols = ['#fb923c', '#fde047', '#f97316', '#fef08a'];
        const n = this.sdN;
        for (let i = 0; i < n; i++) {
            let d = (this.sdPhase + (i / n) * per) % per;
            let x = bz.left, y = bz.top, k = 0;
            for (; k < 4; k++) {
                if (d <= lens[k]) break;
                d -= lens[k];
            }
            const seg = segs[Math.min(k, 3)], L = lens[Math.min(k, 3)] || 1, u = d / L;
            x = seg[0] + (seg[2] - seg[0]) * u;
            y = seg[1] + (seg[3] - seg[1]) * u;
            const wob = 0;                                                  // exactly on the barrier line: no sideways wobble
            const nx = seg[3] - seg[1], ny = seg[0] - seg[2];
            const nl = Math.hypot(nx, ny) || 1;
            x += nx / nl * wob; y += ny / nl * wob;
            const sz = 16 + (i % 5) * 7 + Math.sin(this.sdPhase * 0.05 + i) * 4;
            V.set(wx(x), wy(y), 8);
            Q.identity(); Q.setFromAxisAngle(this.tmpV2 || (this.tmpV2 = new THREE.Vector3(0, 0, 1)), (i * 0.4 + this.sdPhase * 0.01) % 6.28);
            Sc.set(sz, sz, 1);
            M.compose(V, Q, Sc);
            mesh.setMatrixAt(i, M);
            C.set(cols[i % 4]).multiplyScalar(1.6 + (i % 3) * 0.35);
            mesh.setColorAt(i, C);
        }
        mesh.count = n;
        if (!this.sdLine) {                                            // a thin glowing firewall line right on the barrier, under the sparkle cluster
            const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 3), 3));
            this.sdLine = new THREE.Line(g, new THREE.LineBasicMaterial({ color: new THREE.Color('#fb923c').multiplyScalar(2.2), toneMapped: false, transparent: true, opacity: 0.9, depthWrite: false }));
            this.sdLine.frustumCulled = false; this.sdLine.renderOrder = 5; this.scene.add(this.sdLine);
        }
        { const a = this.sdLine.geometry.attributes.position, pts = [[bz.left, bz.top], [bz.right, bz.top], [bz.right, bz.bottom], [bz.left, bz.bottom], [bz.left, bz.top]];
          pts.forEach((q, j) => a.setXYZ(j, wx(q[0]), wy(q[1]), 8)); a.needsUpdate = true; this.sdLine.visible = true; }
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        if (Math.random() < (lowGfx() ? 0.12 : 0.35)) {
            const i = Math.floor(Math.random() * n);
            const e = new THREE.Matrix4();
            mesh.getMatrixAt(i, e);
            const p = new THREE.Vector3().setFromMatrixPosition(e);
            this.sparks(p, Math.random() < 0.6 ? '#fb923c' : '#fde047', lowGfx() ? 1 : 2, 80, 0.35);
        }
    }

    /** drop every lingering effect (a match ended, a replay started or stopped, a new round began) */
    clearAll() {
        for (const f of this.timed) { this.scene.remove(f.obj); try { f.free && f.free(); } catch (e) { /* already freed */ } }
        this.timed.length = 0; if (this._byId) this._byId.clear();
        this.sparks_.length = 0;
        if (this.flames && this.flames.clear) this.flames.clear();
        fxEvents.length = 0;
    }

    update(dt, models) {
        // Cap timed VFX objects so hit-spam / multi-hit rings don't accumulate
        if (this.timed.length > 16) {
            const drop = this.timed.splice(0, this.timed.length - 16);
            for (const e of drop) { try { if (e.obj && e.obj.parent) e.obj.parent.remove(e.obj); if (e.free) e.free(); } catch (_) {} }
        }

        if (this._fxClear !== S.fxClear) { this._fxClear = S.fxClear; this.clearAll(); }
        const cap = Math.max(24, Math.round(140 * (S.fxLod || 1)));
        if (this.timed.length > cap) for (let i = 0; i < this.timed.length - cap; i++) this.timed[i].t = Math.max(this.timed[i].t, this.timed[i].dur - 0.05);      // too many at once: let the oldest finish now
        this.sCap = Math.round(this.MAXS * (S.fxLod || 1));
        this.suddenWall(dt);
        this.#consumeEvents();
        const M = this.tmpM, Q = this.tmpQ, V = this.tmpV, Sc = this.tmpS, C = this.tmpC;

        this.flames.update(dt);

        // ---- timed effects
        for (let i = this.timed.length - 1; i >= 0; i--) {
            const f = this.timed[i];
            f.t += dt;
            const u = clamp01(f.t / f.dur);
            f.step(u);
            if (f.t >= f.dur) { this.scene.remove(f.obj); f.free && f.free(); this.timed.splice(i, 1); }
        }

        // ---- core particles
        let n = 0;
        const pcap = Math.round(this.MAXP * (S.fxLod || 1));
        for (let i = Math.max(0, particles.length - pcap); i < particles.length && n < pcap; i++) {       // over the cap: the newest particles stay, the oldest are skipped
            const p = particles[i];
            const r = Math.max(0.6, p.radius * (0.35 + 0.9 * p.alpha)) * 1.6;
            V.set(wx(p.x), wy(p.y), p.z || 0); Sc.set(r, r, r);
            M.compose(V, Q.identity(), Sc);
            this.pMesh.setMatrixAt(n, M);
            C.copy(this.color(p.color)).multiplyScalar(1.6 * p.alpha);
            this.pMesh.setColorAt(n, C);
            n++;
        }
        if (n !== this.pMesh.count || n > 0) {
            this.pMesh.count = n;
            this.pMesh.instanceMatrix.needsUpdate = true;
            if (this.pMesh.instanceColor) this.pMesh.instanceColor.needsUpdate = true;
        } else this.pMesh.count = 0;

        // ---- sparks (compact in place — no splice thrash)
        n = 0;
        {
            let w = 0;
            for (let i = 0; i < this.sparks_.length; i++) {
                const s = this.sparks_[i];
                s.t += dt;
                if (s.t >= s.life) continue;
                s.v.y -= (s.ball ? 640 : 260) * dt; s.v.multiplyScalar(1 - dt * (s.ball ? 0.6 : 2.2));
                s.p.addScaledVector(s.v, dt);
                this.sparks_[w++] = s;
            }
            this.sparks_.length = w;
        }
        let nb = 0;
        for (const s of this.sparks_) {
            const k = 1 - s.t / s.life;
            if (s.ball) {
                if (nb >= this.sCap) continue;
                const r = (s.r || 4) * (0.75 + 0.35 * k);
                Sc.set(r, r * (0.82 + 0.2 * k), r);
                M.compose(s.p, Q.identity(), Sc);
                this.bMesh.setMatrixAt(nb, M);
                this.bMesh.setColorAt(nb, C.copy(s.c).multiplyScalar(0.55 + 0.45 * k));
                nb++;
                continue;
            }
            if (n >= this.sCap) continue;
            const sp = s.v.length();
            if (sp < 0.001) continue;
            const len = Math.min(46, 5 + sp * 0.07) * (0.35 + k * 0.65);
            Q.setFromUnitVectors(this.up, V.copy(s.v).divideScalar(sp));
            Sc.set(1.6 * (0.4 + k * 0.6), len, 1.6 * (0.4 + k * 0.6));
            M.compose(s.p, Q, Sc);
            this.sMesh.setMatrixAt(n, M);
            this.sMesh.setColorAt(n, C.copy(s.c).multiplyScalar(k));
            n++;
        }
        this.bMesh.count = nb;
        this.bMesh.instanceMatrix.needsUpdate = true;
        if (this.bMesh.instanceColor) this.bMesh.instanceColor.needsUpdate = true;
        this.sMesh.count = n;
        this.sMesh.instanceMatrix.needsUpdate = true;
        if (this.sMesh.instanceColor) this.sMesh.instanceColor.needsUpdate = true;

        // ---- ghosts (afterimages). Low drops them.
        n = 0;
        if (!lowGfx()) for (const f of fighters) {
            for (const g of f.ghosts) {
                if (n >= this.MAXG) break;
                V.set(wx(g.x), wy(g.y), -2); Sc.set(1, 1, 0.55);
                M.compose(V, Q.identity(), Sc);
                this.gMesh.setMatrixAt(n, M);
                this.gMesh.setColorAt(n, C.copy(this.color(g.color || '#67e8f9')).multiplyScalar(1.25 * g.alpha));
                n++;
            }
        }
        this.gMesh.count = n;
        this.gMesh.instanceMatrix.needsUpdate = true;
        if (this.gMesh.instanceColor) this.gMesh.instanceColor.needsUpdate = true;

        // ---- shockwaves
        for (let i = 0; i < this.swPool.length; i++) {
            const m = this.swPool[i], sw = shockwaves[i];
            if (!sw) { m.visible = false; continue; }
            m.visible = true;
            const size = (sw.radius + 80) * 2;
            m.position.set(wx(sw.x), wy(sw.y), -4); m.scale.set(size, size, 1);
            const u = m.material.uniforms;
            u.uSize.value = size; u.uR.value = sw.radius; u.uW.value = 10 + sw.radius * 0.006;
            u.uA.value = Math.max(0, sw.alpha); u.uC.value.set(sw.color);
        }

        // ---- KO beams
        for (let i = 0; i < this.beamPool.length; i++) {
            const g = this.beamPool[i], b = koBeams[i];
            if (!b) { g.visible = false; continue; }
            g.visible = true;
            const a = new THREE.Vector3(wx(b.startX), wy(b.startY), 0), c = new THREE.Vector3(wx(b.targetX), wy(b.targetY), 0);
            const len = a.distanceTo(c) || 1;
            g.position.copy(a).add(c).multiplyScalar(0.5);
            g.quaternion.setFromUnitVectors(this.up, c.clone().sub(a).normalize());
            const w = (b.width / 2) * (0.5 + b.alpha * 0.5);
            g.userData.outer.scale.set(w, len, w); g.userData.inner.scale.set(w * 0.35, len, w * 0.35);
            g.userData.outer.material.opacity = b.alpha * 0.55; g.userData.inner.material.opacity = b.alpha * 0.9;
        }

        // ---- red damage hitboxes only when hitboxes setting is on
        fighters.forEach((f, i) => {
            const m = this.hbPool[i], hb = f.activeHitbox; if (!m) return;
            const tw = m.userData.tw;
            if (!this.showHB || !hb) { m.visible = false; if (tw) tw.visible = false; return; }
            m.visible = true;
            if (hb.rects) { const r0 = hb.rects[0], r1 = hb.rects[1]; m.position.set(wx(r0.x), wy(r0.y), 0); m.scale.set(r0.w, r0.h, 44); if (tw) { tw.visible = true; tw.position.set(wx(r1.x), wy(r1.y), 0); tw.scale.set(r1.w, r1.h, 44); } return; }
            if (tw) tw.visible = false;
            m.position.set(wx(hb.x), wy(hb.y), 0); m.scale.set(hb.w, hb.h, 44);
        });

        // ---- core orbs in flight
        this.chargeT += dt;
        for (let i = 0; i < this.orbPool.length; i++) {
            const g = this.orbPool[i], o = orbs[i];
            if (!o) { g.visible = false; continue; }
            g.visible = true;
            const pulse = 1 + Math.sin(this.chargeT * 18 + i) * 0.07;
            g.position.set(wx(o.x), wy(o.y), 0);
            const kind = o.kind || 0, u = g.userData, alt = kind === 'boulder' || kind === 'void' || kind === 'bubble' || kind === 'bomb' || kind === 'firerocket' || kind === 'thunder' || kind === 'drill';
            u.core.visible = u.mid.visible = u.halo.visible = !alt;
            u.rock.visible = kind === 'boulder'; u.voidG.visible = kind === 'void'; u.bub.visible = kind === 'bubble' || kind === 'bomb'; u.rk.visible = kind === 'firerocket'; u.th.visible = kind === 'thunder'; u.chips.visible = u.fw.visible = false;
            if (u.dr) u.dr.visible = kind === 'drill';
            if (kind === 'drill') {                                       // the Driller's Spiral Bullet: a real golden drill bit, tip first, spinning
                if (!u.dr) {
                    const gold = new THREE.MeshStandardMaterial({ color: '#fbbf24', metalness: 0.9, roughness: 0.25, emissive: new THREE.Color('#f59e0b'), emissiveIntensity: 0.55 });
                    const dg = new THREE.Group(), cone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 2.6, 10), gold); cone.rotation.z = -Math.PI / 2; cone.position.x = 0.5; dg.add(cone);
                    for (let q = 0; q < 4; q++) { const rg = new THREE.Mesh(new THREE.TorusGeometry(0.56 - q * 0.12, 0.07, 5, 12), gold); rg.rotation.y = Math.PI / 2; rg.position.x = -0.5 + q * 0.5; dg.add(rg); }
                    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.7, 10), gold); base.rotation.z = Math.PI / 2; base.position.x = -1.1; dg.add(base);
                    u.dr = new THREE.Group(); u.drSpin = dg; u.dr.add(dg); g.add(u.dr);
                }
                u.dr.visible = true; g.scale.setScalar(Math.max(10, o.r) * 1.7); u.dr.rotation.z = Math.atan2(-o.vy, o.vx); u.drSpin.rotation.x += dt * 30;
                if (Math.random() < 0.8) this.sparks(g.position.clone(), Math.random() < 0.5 ? '#fde68a' : '#fbbf24', 1, 70, 0.25);
            } else if (kind === 'water') { this.#paintOrb(g, o.r * pulse, '#38bdf8', 1); if (Math.random() < 0.7) this.sparks(g.position.clone(), '#bae6fd', 1, 60, 0.3, 'down'); }
            else if (kind === 'firerocket') {
                g.scale.setScalar(o.r * 1.9); u.rk.rotation.z = Math.atan2(-o.vy, o.vx);
                const f = 1 + Math.sin(this.chargeT * 40 + i) * 0.25; u.rflame.scale.set(1 * f, 1, 1); u.rflame2.scale.set(0.55 * f, 0.65, 0.55);
                if (Math.random() < 0.9) this.sparks(g.position.clone().add(new THREE.Vector3(-Math.cos(Math.atan2(-o.vy, o.vx)) * o.r * 2.6, -Math.sin(Math.atan2(-o.vy, o.vx)) * o.r * 2.6, 0)), Math.random() < 0.5 ? '#fb923c' : '#fde047', 1, 120, 0.35);
            } else if (kind === 'thunder') {
                g.scale.setScalar(o.r * pulse); u.tr1.rotation.z += dt * 9; u.tr2.rotation.z -= dt * 11; u.tr1.rotation.y += dt * 5;
                if (Math.random() < 0.9) this.sparks(g.position.clone(), Math.random() < 0.5 ? '#fde047' : '#ffffff', 2, 220, 0.25);
                if (Math.random() < 0.25) this.ring(g.position.clone(), o.r, o.r + 50, 0.15, '#fde047', 'screen');
            } else if (kind === 'boulder') {
                g.scale.setScalar(o.r);
                { const swd = u.rock.userData.sw; if (swd) { if (swd.visible !== !!o.sword) { swd.visible = !!o.sword; u.rock.children.forEach(c => { if (c !== swd) c.visible = !o.sword; }); } } }
                if (o.sword) { u.rock.rotation.set(0, 0, Math.atan2(-o.vy, o.vx)); g.scale.setScalar(o.r * 0.9); }
                else { u.rock.rotation.x += dt * 4; u.rock.rotation.y += dt * 3; }
                if (Math.random() < 0.9) this.sparks(g.position.clone(), o.sword ? '#e2e8f0' : '#a8a29e', 1, 90, 0.4, 'down');
                if (Math.random() < 0.3) this.sparks(g.position.clone(), '#fb923c', 1, 80, 0.25);
            } else if (kind === 'void') {
                g.scale.setScalar(o.r * pulse); u.vr.rotation.z += dt * 5; u.vr2.rotation.z -= dt * 7;
                if (Math.random() < 0.7) this.sparks(g.position.clone(), '#a855f7', 1, 100, 0.35);
            } else if (kind === 'bomb') {                                 // Ember's cluster bomb: an orange outlined, slightly orange see-through bubble full of burning sparks
                g.scale.setScalar(o.r * (1 + Math.sin(this.chargeT * 9 + i) * 0.03));
                u.bub.children[0].material.color.set('#fb923c').multiplyScalar(1.2); u.bub.children[0].material.opacity = 0.035;     // the inside is almost completely clear
                u.bub.children[1].material.color.set('#fb923c').multiplyScalar(4); u.bub.children[1].material.opacity = 1;          // a bright, glowing rim
                if (!u.bombGlow) {                                                                                                    // an extra wide soft halo around the rim
                    u.bombGlow = [1.06, 1.14, 1.26].map((k, n) => { const m = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color('#f97316').multiplyScalar(2.4), transparent: true, opacity: 0.34 / (n + 1), blending: ADD, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); m.scale.setScalar(k); m.position.z = -0.02; u.bub.add(m); return m; });
                }
                for (const m of u.bombGlow) m.visible = true;
                if (Math.random() < 0.5) {                                                                                           // clusters of sharp plus-shaped stars (the melee tick sparkle) drifting inside
                    const ang = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * o.r * 0.78;
                    this.star(g.position.clone().add(new THREE.Vector3(Math.cos(ang) * rr, Math.sin(ang) * rr, 0)), o.r * (0.16 + Math.random() * 0.3), Math.random() < 0.7 ? '#fb923c' : '#fde047', 0.28, 4);
                }
                if (Math.random() < 0.25) this.sparks(g.position.clone(), '#fde047', 1, 40, 0.4, 'up');
            } else if (kind === 'bubble') {
                u.bub.children[0].material.color.set('#7dd3fc').multiplyScalar(1.4); u.bub.children[0].material.opacity = 0.2; u.bub.children[1].material.color.set('#e0f2fe').multiplyScalar(2); u.bub.children[1].material.opacity = 0.85; if (u.bombGlow) for (const m of u.bombGlow) m.visible = false;
                g.scale.setScalar(o.r * (1 + Math.sin(this.chargeT * 7 + i) * (o.cap ? 0.05 : 0.025)));
                if (Math.random() < 0.15) this.sparks(g.position.clone(), '#e0f2fe', 1, 50, 0.4, 'up');
            } else { this.#paintOrb(g, o.r * pulse, o.color, 1); if (Math.random() < 0.8) this.sparks(g.position.clone(), o.color, 1, 70, 0.28); }
        }
        // ---- Ember's jetpack: three rocket boosters blaze on his back while Phoenix Dash lasts
        for (const f of fighters) {
            if (!f.active || !f.sx || f.sx.k !== 'rocket' || f.char !== 'ember') continue;
            const ax = Math.cos(f.sx.ang), ay = Math.sin(f.sx.ang);
            for (let k = -1; k <= 1; k++) {
                const pos = new THREE.Vector3(wx(f.x) - ax * 18 - ay * k * 12 * 0, wy(f.y) + ay * 18 + k * 12, -8);
                this.sparks(pos, k === 0 ? '#fde047' : '#fb923c', 2, 220, 0.3, 'down');
                if (Math.random() < 0.35) this.sparks(pos, '#ffffff', 1, 120, 0.2, 'down');
            }
        }
        // ---- the orb a fighter is charging (grows with the charge). Every character has its own look.
        fighters.forEach((f, i) => {
            const g = this.chargePool[i]; if (!g) return;
            const rolling = !!(f.sx && f.sx.k === 'roll');
            // Low-mode Umbra up-F: void ball indicator on the player (visual only). Never while backstab-cloaked.
            const flightMark = !!(f._umbraFlightMark && lowGfx() && !(f.cloakT > 0) && f.sx && f.sx.k === 'rocket');
            if (!f.active || f.out || f.cloakT > 0 || !(f.charging || rolling || flightMark) || S.gameState !== 'playing') { g.visible = false; return; }
            const u = g.userData; u.core.visible = u.mid.visible = u.halo.visible = true; u.rock.visible = u.voidG.visible = u.chips.visible = u.fw.visible = false;
            if (u.magma) u.magma.visible = false;
            g.visible = true;
            if (flightMark) {
                // Umbra Void Orb look, fixed size on the body — no tracking, no damage
                u.core.visible = u.mid.visible = u.halo.visible = false;
                if (u.rock) u.rock.visible = false; if (u.bub) u.bub.visible = false; if (u.rk) u.rk.visible = false; if (u.th) u.th.visible = false;
                u.voidG.visible = true;
                const r = (f.height || 68) * 0.42;
                g.position.set(wx(f.x), wy(f.y), 8);
                g.scale.setScalar(r * (1 + Math.sin(this.chargeT * 14) * 0.06));
                if (u.vr) u.vr.rotation.z += dt * 6; if (u.vr2) u.vr2.rotation.z -= dt * 8;
                return;
            }
            if (rolling) {
                // Full-body magma fireball: diameter ≈ fighter height (covers the model)
                const c = f.sx.c || 0;
                const diam = (f.height || 68) * 1.05;          // slightly larger than the body
                const r = diam * 0.5 * (1 + Math.sin(this.chargeT * 22) * 0.04);
                const u = g.userData;
                u.core.visible = u.mid.visible = u.halo.visible = false;
                u.rock.visible = u.voidG.visible = u.chips.visible = u.fw.visible = false;
                if (u.bub) u.bub.visible = false;
                if (u.rk) u.rk.visible = false;
                if (u.th) u.th.visible = false;
                u.magma.visible = true;
                g.position.set(wx(f.x), wy(f.y), 10);
                g.scale.setScalar(r);
                // cracked rock always under; fire layers ramp with charge
                // c 0→0.45: magma cracks brighten; 0.45→0.85: white fire blooms; 0.85→1: blue takes over
                const rockEm = 0.8 + Math.min(1, c / 0.45) * 0.9;
                u.magmaRock.material.emissiveIntensity = rockEm;
                u.magmaRock.rotation.y += dt * (1.2 + c * 2.5);
                u.magmaRock.rotation.x += dt * 0.7;
                u.magmaGlow.material.opacity = 0.02 + Math.min(1, c / 0.4) * 0.18;
                u.magmaGlow.material.color.set(c < 0.5 ? '#ef4444' : '#fb923c').multiplyScalar(1.8);
                // white fire
                const wT = Math.max(0, Math.min(1, (c - 0.35) / 0.4));
                u.magmaFire.material.opacity = wT * 0.7;
                u.magmaFire.material.color.set('#f8fafc').multiplyScalar(1.5 + wT * 0.6);
                u.magmaFire.scale.setScalar(1.08 + wT * 0.12);
                // blue fire
                const bT = Math.max(0, Math.min(1, (c - 0.7) / 0.3));
                u.magmaHalo.material.opacity = bT * 0.75;
                u.magmaHalo.material.color.set('#38bdf8').multiplyScalar(1.6 + bT * 0.8);
                u.magmaHalo.scale.setScalar(1.2 + bT * 0.25);
                // spin-dash slant on the BALL only while charging
                if (f.sx.ph === 'charge') {
                    const dir = f.sx.d || f.facing || 1;
                    g.rotation.z = -dir * c * 0.95;
                    g.scale.set(r * (1 + c * 0.12), r * Math.max(0.5, 1 - c * 0.38), r);
                } else {
                    const dir = Math.sign(f.vx || f.sx.d || 1);
                    g.rotation.z = -dir * 0.2;
                    g.rotation.x += dt * 8 * dir;
                    g.scale.set(r * 1.08, r * 0.9, r);
                }
                // the magma shell burns away as the white fire takes over, and the blue phase is one smooth fireball
                const burn = Math.max(0, Math.min(1, (c - 0.3) / 0.45));
                u.magmaRock.scale.setScalar(1 - 0.5 * burn * burn);
                u.magmaRock.material.emissive.set(bT > 0.3 ? '#7cc4ff' : '#ffffff');
                u.magmaFire.scale.setScalar((1.04 + 0.1 * burn) * (1 + Math.sin(this.chargeT * 17) * 0.03));
                u.magmaFire.material.opacity = Math.min(0.55, wT * 0.55) * (1 - 0.6 * bT);
                if (bT > 0) u.magmaGlow.material.color.set('#2f8cff').multiplyScalar(1.8);
                u.magmaFire.material.color.set('#fff7ed').lerp(new THREE.Color('#38bdf8'), bT).multiplyScalar(1.15);
                u.magmaHalo.material.color.set('#2f8cff').multiplyScalar(1.1);
                u.magmaHalo.material.opacity = bT * 0.7;
                u.magmaHalo.scale.setScalar((1.2 + 0.25 * bT) * (1 + Math.sin(this.chargeT * 9) * 0.025));
                // sparks / fire trail — heavy cost; off on Low (ball mesh is enough)
                if (!lowGfx()) {
                    this.flames.feed(i, g.position, r * 0.8, c, (f.vx || 0) * 60, -(f.vy || 0) * 60, dt, f.sx.ph === 'charge');
                    const sparkCol = bT > 0.4 ? '#7dd3fc' : (wT > 0.4 ? '#f8fafc' : '#fb923c');
                    if (Math.random() < 0.3) this.sparks(g.position.clone(), sparkCol, 1, 120 + 80 * c, 0.28);
                    if (f.sx.ph === 'charge' && Math.random() < 0.4 + c * 0.4) {
                        const a = Math.random() * 6.28;
                        this.spray(g.position.clone().add(new THREE.Vector3(Math.cos(a) * r * 1.2, Math.sin(a) * r * 1.2, 0)), a + Math.PI, sparkCol, 1, 360, 0.1, 0.16);
                    }
                }
                return;
            }
            if (u.magma) u.magma.visible = false;
            const c = Math.min(1, f.chargeFrames / CHARGE_MAX), full = c >= 1;
            const r = (5 + 15 * c) * (1 + Math.sin(this.chargeT * 30) * 0.08);
            g.position.set(wx(f.x + f.facing * (30 + 8 * c)), wy(f.y - 2), 8);
            const hot = full ? (S.match ? '#a855f7' : f === p1 ? '#a855f7' : '#fb923c') : f.color;
            const pos = g.position.clone();
            switch (f.char) {
                case 'terra': {                             // a boulder that gathers rocks as it charges
                    u.core.visible = u.mid.visible = u.halo.visible = false; u.rock.visible = u.chips.visible = true;
                    g.scale.setScalar(9 + 24 * c); u.rock.rotation.x += dt * 2; u.rock.rotation.y += dt * 1.5; u.chips.rotation.y += dt * (1 + 3 * c); u.chips.rotation.x += dt * 1.2;
                    u.chips.children.forEach((ch, k) => { ch.visible = k < 1 + Math.floor(c * 6.5); });
                    if (Math.random() < 0.5) this.sparks(pos, '#a8a29e', 1, 80, 0.35, 'down');
                    break;
                }
                case 'ember': {                             // a stirred cluster of fireworks
                    u.core.visible = u.mid.visible = u.halo.visible = false; u.fw.visible = true;
                    g.scale.setScalar(14 + 22 * c);
                    const n = 3 + Math.floor(c * 5);
                    u.fw.children.forEach((b, k) => { b.visible = k < n; const a = this.chargeT * (5 + 4 * c) + k * 0.8, rr = 0.7 + 0.35 * Math.sin(this.chargeT * 3 + k); b.position.set(Math.cos(a) * rr, Math.sin(a * 1.3) * rr, Math.sin(a) * 0.4); });
                    if (Math.random() < 0.35 + c * 0.6) { const cols = ['#fb923c', '#fde047', '#f472b6', '#38bdf8', '#a3e635']; this.sparks(pos, cols[Math.floor(Math.random() * cols.length)], 3 + Math.floor(c * 4), 200 + 120 * c, 0.4); }
                    if (full && Math.floor(this.chargeT * 10) % 5 === 0) this.star(pos, 90, '#fde047', 0.18, 8);
                    break;
                }
                case 'tide': {                              // a growing water ball
                    this.#paintOrb(g, r * 1.5, '#38bdf8', 0.9 + 0.1 * c);
                    if (Math.random() < 0.6) this.sparks(pos.clone().add(new THREE.Vector3((Math.random() - 0.5) * r * 3, (Math.random() - 0.5) * r * 3, 0)), '#bae6fd', 1, 50, 0.45, 'up');
                    if (full && Math.floor(this.chargeT * 10) % 5 === 0) this.ring(pos, r, r + 60, 0.25, '#e0f2fe', 'screen');
                    break;
                }
                case 'umbra': {                             // a pulsing void
                    u.core.visible = u.mid.visible = u.halo.visible = false; u.voidG.visible = true;
                    g.scale.setScalar(r * 1.2); u.vr.rotation.z += dt * 6; u.vr2.rotation.z -= dt * 8;
                    if (Math.random() < 0.7) { const a = Math.random() * 6.28; this.spray(pos.clone().add(new THREE.Vector3(Math.cos(a) * 90, Math.sin(a) * 90, 0)), a + Math.PI, '#a855f7', 1, 420, 0.1, 0.2); }
                    break;
                }
                case 'volt': {                              // crackling electricity
                    this.#paintOrb(g, r * 1.25, '#fde047', 1);
                    if (Math.random() < 0.9) this.sparks(pos, Math.random() < 0.5 ? '#fde047' : '#ffffff', 2 + Math.floor(c * 3), 240, 0.2);
                    if (Math.random() < 0.3) this.ring(pos, r, r + 40 + 40 * c, 0.12, '#fde047', 'screen');
                    break;
                }
                case 'zephyr': {                            // a whirl of wind
                    this.#paintOrb(g, r * 0.9, '#a7f3d0', 0.7);
                    for (let k = 0; k < 2; k++) { const a = this.chargeT * 12 + k * 3.14; this.sparks(pos.clone().add(new THREE.Vector3(Math.cos(a) * (40 + 30 * c), Math.sin(a) * (40 + 30 * c), 0)), '#ecfeff', 1, 40, 0.25); }
                    if (Math.random() < 0.3) this.ring(pos, 20, 70 + 50 * c, 0.2, '#a7f3d0', 'screen');
                    break;
                }
                case 'bulwark': {                           // a plated iron sphere
                    this.#paintOrb(g, r * 1.3, '#cbd5e1', 0.8);
                    if (Math.random() < 0.4) this.sparks(pos, '#e2e8f0', 1, 70, 0.3);
                    if (full && Math.floor(this.chargeT * 10) % 5 === 0) this.ring(pos, r, r + 50, 0.2, '#94a3b8', 'screen');
                    break;
                }
                default: {                                  // Luminent: the energy orb
                    this.#paintOrb(g, r, hot, 0.8 + 0.2 * c);
                    if (Math.random() < 0.5 + c * 0.5) {
                        const a = Math.random() * Math.PI * 2, d = 50 + 60 * c;
                        this.spray(pos.clone().add(new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d, 0)), a + Math.PI, hot, 1, d * 5, 0.1, 0.18);
                    }
                    if (full && Math.floor(this.chargeT * 12) % 6 === 0) this.ring(pos, r, r + 40, 0.2, '#ffffff', 'screen');
                }
            }
        });

        // ---- aim line
        const ta = mouse.touchMode ? mouse.touchAim : null;
        const show = S.gameState === 'playing';   // on phones the guide follows the joystick (or the facing) unless the grab / grid is being aimed
        this.aim.visible = show;
        if (show) {
            const a = this.aim.geometry.attributes.position;
            const me = fighters[S.mySlot || 0] || p1;
            a.setXYZ(0, wx(me.x), wy(me.y), 3);
            if (ta) a.setXYZ(1, wx(me.x) + ta[0] * 520, wy(me.y) - ta[1] * 520, 3); else a.setXYZ(1, wx(mouse.worldX), wy(mouse.worldY), 3);
            a.needsUpdate = true;
            this.aim.computeLineDistances();
        }
    }
}

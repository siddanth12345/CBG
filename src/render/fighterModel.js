// A procedural 3D fighter: a jointed rig built from primitives, driven every frame by the
// *read-only* simulation state of its Fighter (position, velocity, attackKind, timers...).
// Nothing in here feeds back into gameplay.
//
// Local model space: +Y up, +Z = the way the fighter faces, +X = the fighter's right arm.
// The rig is mirrored for left/right facing by yawing the whole model, so every pose below
// is authored once, facing forward.
import { charOf } from '../characters.js';
import { MELEE } from '../melees.js';
import * as THREE from 'three';
import { S, viewerFighter, BW_MELEE, gpOf } from '../gameCore.js';
import { wx, wy, clamp01, lerp, smooth, seg, D2R } from './space.js';
import { buildDecor, tickDecor, disposeDecor } from './charDecor.js';
import { Trail } from './trail.js';
import { lowGfx, getHitboxes } from '../gfx.js';
import { buildSword } from './swordModel.js';

const BLADE_LEN = 40, LS_REST = -1.1;
const WHITE = new THREE.Color(0xffffff), YELLOW = new THREE.Color(0xfacc15);
const ATTACK_FRAMES = 18;

// ---- Bulwark's great-sword melees (frames of a 60-frame, 1 s swing; the hit window opens at frame ~38).
// columns: lSx, lSz, lE, blade angle (0 up, 90 forward, 180 down, 270 back), lean, torsoY, twist, dy, fwd, lHx, rHx, lK, rK, headX ; [frame, values, easing]
import { BW_KEYS, TIDE_KEYS, bwEval } from '../bwSword.js';
const BW_UP = new THREE.Vector3(0, 1, 0), BW_REST = new THREE.Euler(0, 0, 0.06);
// ----------------------------------------------------------------- poses
const POSE_DEFAULT = {
    dy: 0, fwd: 0,
    lean: 0, twist: 0, roll: 0,           // body (tilt group)
    spin: 0, pitch: 0,                    // screen-plane rotation (flip group), degrees
    torsoX: 0, torsoY: 0, torsoZ: 0,
    headX: 0, headY: 0, headZ: 0,
    rSx: 8, rSz: 10, rSy: 0, rE: 18,      // right arm: swing fwd / splay out / twist / elbow bend
    lSx: 8, lSz: 10, lSy: 0, lE: 18,
    rHx: 0, rHz: 3, rK: 0,                // right leg: swing fwd / splay / knee bend
    lHx: 0, lHz: 3, lK: 0,
    blade: 0, aura: 0,
};
const POSE_KEYS = Object.keys(POSE_DEFAULT);
const newPose = () => ({ ...POSE_DEFAULT });

export class FighterModel {
    /**
     * @param {THREE.Scene} scene
     * @param {object} fighter   the simulation Fighter (read only)
     * @param {object} opts      { variant: 'hero' | 'rival', fx: Effects }
     */
    constructor(scene, fighter, { variant = 'hero', fx, light = true } = {}) {
        this.useLight = light;
        this.builtColor = fighter.color;
        this.f = fighter;
        this.fx = fx;
        this.variant = variant;
        this.scene = scene;
        this.cur = newPose();
        this.tintables = [];
        this.mats = [];
        this.t = Math.random() * 10;
        this.runPhase = 0;
        this.yaw = 0;
        this.tumble = 0;
        this.lastJumps = fighter.jumpsLeft;
        this.wasAir = false;
        this.flipT = 99; this.hopT = 99; this.bfT = 99; this.bfS = -1; this.lastBf = 0;
        this.lastAtkU = 0;
        this.lastSerial = fighter.attackSerial;
        this.lastThrow = 0;
        this.firedAtk = {};
        this.prevPos = new THREE.Vector3(wx(fighter.x), wy(fighter.y), 0);
        this.greyAmt = 0;
        this.whiteAmt = 0;                 // charging a melee: whitish glow
        this.spinYaw = 0;                  // sword-spin: extra yaw
        this.tugT = 99;                    // balloon-string tug (extra jumps)
        this.glintT = 0;
        this.visFacing = 1;
        this.v3 = new THREE.Vector3();
        this.v3b = new THREE.Vector3();

        this.#build();
        this.#buildExtras();
        buildDecor(this, this._ctx);

        const base = this.baseColor;
        const mk = (color, boost = 1.6) => new Trail(scene, { color, boost });
        this.trails = {
            blade: mk(base, 2.2), fistR: mk('#e0f2fe', 1.5), fistL: mk('#e0f2fe', 1.5),
            footR: mk(base, 1.8), footL: mk(base, 1.8), body: mk(base, 1.5),
        };
        this.trails.body.max = 28;
        if (this.f && this.f.char === 'bulwark') {                       // heavy swings leave a long, bright ribbon
            scene.remove(this.trails.blade.mesh); this.trails.blade.geo.dispose();
            this.trails.blade = new Trail(scene, { color: base, boost: 3, max: 44, life: 0.55 });
        }
    }

    // ============================================================ build
    #mat(color, { metal = 0.3, rough = 0.5, emissive = null, ei = 0, tint = null } = {}) {
        const m = new THREE.MeshStandardMaterial({
            color, metalness: metal, roughness: rough, transparent: false,
            emissive: emissive ?? 0x000000, emissiveIntensity: ei,
        });
        this.mats.push(m);
        if (tint) this.tintables.push({ m, base: m.color.clone(), emis: m.emissive.clone(), grey: new THREE.Color(tint) });
        return m;
    }

    #build() {
        const f = this.f;
        const base = new THREE.Color(f.color);
        this.baseColor = base.clone();

        const armor = this.#mat(base.clone().multiplyScalar(0.62), { metal: 0.6, rough: 0.3, tint: '#7a7f89' });
        const armorDark = this.#mat(base.clone().multiplyScalar(0.26), { metal: 0.6, rough: 0.38, tint: '#4a4f58' });
        const CH = charOf(f.char), L = CH.look;
        this.builtChar = f.char; this.charLook = L;
        const suit = this.#mat(L.suit, { metal: 0.25, rough: 0.65 });
        const trim = this.#mat(L.trim, { metal: 0.85, rough: 0.22 });
        const glow = this.#mat(base.clone().multiplyScalar(0.25), { emissive: base, ei: 2.6, tint: '#5a5f68' });
        this.glowMat = glow;

        const M = (geo, mat) => {
            const m = new THREE.Mesh(geo, mat);
            if (!geo.boundingSphere) geo.computeBoundingSphere();
            m.castShadow = geo.boundingSphere.radius >= 8;                    // only the big body parts cast shadows: the small ones (fingers, trim, studs) doubled the draw calls for nothing
            return m;
        };
        const G = (parent, x = 0, y = 0, z = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); parent.add(g); return g; };
        const cap = (r, len) => new THREE.CapsuleGeometry(r, len, 5, 10);

        this.root = new THREE.Group();
        this.flip = G(this.root);
        this.yawG = G(this.flip);
        const csc = CH.scale || 1; this.flip.scale.setScalar(csc); this.flip.position.y = 41 * (csc - 1);
        this.charScale = csc;
        this.tilt = G(this.yawG);
        this.scene.add(this.root);

        // pelvis (origin = hip joints, y = -8 from the hitbox centre)
        const pelvis = this.pelvis = G(this.tilt, 0, -8, 0);
        const hipBox = M(new THREE.BoxGeometry(15, 6.4, 10), suit); hipBox.position.y = 1; pelvis.add(hipBox);
        const belt = M(new THREE.BoxGeometry(16.6, 2.4, 11.2), trim); belt.position.set(0, 3.8, 0); pelvis.add(belt);
        const buckle = M(new THREE.OctahedronGeometry(2.3, 0), glow); buckle.scale.z = 0.55; buckle.position.set(0, 3.8, 5.9); pelvis.add(buckle);

        // torso
        const torso = this.torso = G(pelvis, 0, 3, 0);
        const abdomen = M(new THREE.CylinderGeometry(5.4, 6.2, 7, 12), suit); abdomen.position.y = 3.5; torso.add(abdomen);
        const chest = M(cap(6.0, 5), armor); chest.scale.set(1.5, 1, 0.98); chest.position.y = 10; torso.add(chest);
        const chestPlate = M(new THREE.BoxGeometry(9.5, 7, 2.2), armorDark); chestPlate.position.set(0, 10.5, 6.4); torso.add(chestPlate);
        const gem = M(new THREE.OctahedronGeometry(2.9, 0), glow); gem.scale.set(1, 1.35, 0.6); gem.position.set(0, 10.5, 7.8); torso.add(gem);
        this.gem = gem;
        const pack = M(new THREE.BoxGeometry(10, 11, 4.4), armorDark); pack.position.set(0, 10.5, -6.6); torso.add(pack);
        for (const s of [-1, 1]) {
            const vent = M(new THREE.BoxGeometry(1.6, 6, 1.2), glow); vent.position.set(s * 3.2, 10.5, -9); torso.add(vent);
        }
        // luminary halo mounted on the back
        this.halo = G(torso, 0, 13, -10.5);
        const ring = M(new THREE.TorusGeometry(13.5, 0.85, 8, 40), glow); this.halo.add(ring);
        const ring2 = M(new THREE.TorusGeometry(10, 0.45, 6, 32), trim); this.halo.add(ring2);
        for (let i = 0; i < 4; i++) {
            const tick = M(new THREE.BoxGeometry(1.4, 3.6, 1.4), glow);
            const a = i * Math.PI / 2;
            tick.position.set(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 0); tick.rotation.z = a + Math.PI / 2;
            this.halo.add(tick);
        }
        this.haloRing2 = ring2;

        // neck + head
        const neck = M(new THREE.CylinderGeometry(2.6, 3.2, 3.2, 10), suit); neck.position.y = 16.8; torso.add(neck);
        const head = this.head = G(torso, 0, 18, 0);
        const helm = M(new THREE.SphereGeometry(9.6, 24, 18), armor); helm.scale.set(1, 0.97, 1.04); helm.position.y = 9.6; head.add(helm);
        const visor = M(cap(1.9, 10.5), glow); visor.rotation.z = Math.PI / 2; visor.position.set(0, 10.2, 8.4); head.add(visor);
        const chin = M(new THREE.BoxGeometry(8.4, 3.2, 5.4), armorDark); chin.position.set(0, 3.6, 6.2); head.add(chin);
        for (const s of [-1, 1]) {
            const ear = M(new THREE.CylinderGeometry(2.8, 2.8, 2.6, 14), trim); ear.rotation.z = Math.PI / 2; ear.position.set(s * 9.4, 9.6, 0); head.add(ear);
            const earG = M(new THREE.CylinderGeometry(1.4, 1.4, 2.9, 10), glow); earG.rotation.z = Math.PI / 2; earG.position.set(s * 9.5, 9.6, 0); head.add(earG);
        }
        const ac = (op) => new THREE.Color(base).multiplyScalar(op);
        if (L.head === 'crest' && this.variant === 'hero') {
            const crest = M(new THREE.BoxGeometry(1.8, 8, 13), armorDark); crest.position.set(0, 18.4, -1.4); crest.rotation.x = -0.22; head.add(crest);
            const stripe = M(new THREE.BoxGeometry(2.1, 1.2, 12), glow); stripe.position.set(0, 21.6, -2.2); stripe.rotation.x = -0.22; head.add(stripe);
        } else if (L.head === 'crest') {
            for (const s of [-1, 1]) {
                const horn = M(new THREE.ConeGeometry(2.6, 13, 7), armorDark); horn.position.set(s * 6.2, 18.4, -1.2);
                horn.rotation.set(-0.35, 0, -s * 0.5); head.add(horn);
                const tip = M(new THREE.ConeGeometry(1.15, 5, 6), glow); tip.position.set(s * 9.6, 23.2, -2.4);
                tip.rotation.set(-0.35, 0, -s * 0.5); head.add(tip);
            }
        }

        this.swK = 0; this.bwSw = null; this.bwA = 293; this.bwOn = 0; this.bwFr = -1; this.bwLen = 100;
        this.sway = [];                                       // trailing bits (scarf, ribbons, cape) that swing with movement
        const trailer = (parent, w, h, x, y, z, mat, kind) => { const g = G(parent, x, y, z); const m = M(new THREE.BoxGeometry(w, h, 0.9), mat); m.position.y = -h / 2; g.add(m); g.userData.kind = kind; this.sway.push(g); return g; };
        const HM = {
            bucket: () => {
                const h2 = M(new THREE.BoxGeometry(19.6, 6, 18), armorDark); h2.position.set(0, 20, 0); head.add(h2);
                const fin = M(new THREE.BoxGeometry(2.4, 12, 16), glow); fin.position.set(0, 24, -1); head.add(fin);
                for (const sd of [-1, 1]) { const ch = M(new THREE.BoxGeometry(2.4, 8, 8), trim); ch.position.set(sd * 9.8, 6, 4); head.add(ch); }
            },
            ribbon: () => {
                const band = M(new THREE.TorusGeometry(9.8, 1.1, 6, 24), glow); band.rotation.x = Math.PI / 2; band.position.y = 12.4; head.add(band);
                for (const dy of [0, 3]) trailer(head, 3.2, 20, 0, 13 - dy, -9, glow, 'ribbon');
            },
            flame: () => {
                for (let i = -2; i <= 2; i++) {
                    const c = M(new THREE.ConeGeometry(2.8 - Math.abs(i) * 0.4, 11 - Math.abs(i) * 1.6, 6), glow);
                    c.position.set(i * 3.4, 20.5 - Math.abs(i) * 0.8, -1.5); c.rotation.z = -i * 0.22; head.add(c);
                }
            },
            fin: () => {
                for (let i = 0; i < 3; i++) {
                    const c = M(new THREE.ConeGeometry(2.4, 12 - i * 2, 4), glow);
                    c.position.set(0, 18.5 - i * 0.8, -3 - i * 3.6); c.rotation.x = -0.9 - i * 0.2; head.add(c);
                }
                for (const sd of [-1, 1]) { const f2 = M(new THREE.ConeGeometry(2.6, 9, 4), trim); f2.rotation.z = Math.PI / 2 * -sd; f2.position.set(sd * 11.4, 11, 0); head.add(f2); }
            },
            spikes: () => {
                for (let i = 0; i < 6; i++) {
                    const a = (i / 5 - 0.5) * 2.2;
                    const c = M(new THREE.ConeGeometry(1.8, 12, 4), glow);
                    c.position.set(Math.sin(a) * 6.5, 20 + Math.cos(a) * 3, -2); c.rotation.z = -a * 0.9; head.add(c);
                }
            },
            tophat: () => {                                                  // Umbra: a tall top hat with a glowing band
                const brim = M(new THREE.CylinderGeometry(12.4, 12.4, 1.4, 24), armorDark); brim.position.set(0, 19.4, -0.6); brim.rotation.x = -0.08; head.add(brim);
                const crown = M(new THREE.CylinderGeometry(7.4, 8.2, 12, 20), armorDark); crown.position.set(0, 26, -0.8); crown.rotation.x = -0.08; head.add(crown);
                const band = M(new THREE.CylinderGeometry(8.35, 8.35, 2.4, 20), glow); band.position.set(0, 21.4, -0.7); band.rotation.x = -0.08; head.add(band);
                const top = M(new THREE.CylinderGeometry(7.4, 7.4, 0.5, 20), trim); top.position.set(0, 32.2, -1.1); top.rotation.x = -0.08; head.add(top);
                this.hatParts = [brim, crown, band, top];
            },
            rocks: () => {
                for (let i = 0; i < 5; i++) {
                    const c = M(new THREE.DodecahedronGeometry(3.2 + (i % 2), 0), armorDark);
                    c.position.set((i - 2) * 4.6, 19 + (i % 2) * 1.6, -1 + (i % 3)); c.rotation.set(i, i * 2, 0); head.add(c);
                }
            },
        };
        if (HM[L.head]) HM[L.head]();

        // arms
        const makeArm = (s) => {
            const sh = G(torso, s * 11, 13.4, 0);
            const pauld = M(new THREE.SphereGeometry(4.9, 14, 12), armor); pauld.scale.set(1, 0.86, 1); pauld.position.x = s * 1.4; sh.add(pauld);
            const ring = M(new THREE.TorusGeometry(4.6, 0.55, 6, 18), glow); ring.rotation.y = Math.PI / 2; ring.position.x = s * 1.4; sh.add(ring);
            const up = M(cap(2.5, 6.6), suit); up.position.y = -6.4; sh.add(up);
            const el = G(sh, 0, -11.8, 0);
            el.add(M(new THREE.SphereGeometry(2.55, 10, 8), trim));
            const fore = M(cap(2.45, 6.0), armor); fore.position.y = -6; el.add(fore);
            const wr = G(el, 0, -11.6, 0);
            const fist = M(new THREE.SphereGeometry(3.5, 12, 10), trim); fist.position.y = -2.4; wr.add(fist);
            const knuckle = M(new THREE.BoxGeometry(5.4, 1.8, 3.6), glow); knuckle.position.set(0, -2.4, 2.3); wr.add(knuckle);
            return { sh, el, wr };
        };
        this.armR = makeArm(1);
        this.armL = makeArm(-1);

        // legs
        const makeLeg = (s) => {
            const hip = G(pelvis, s * 4.7, 0, 0);
            const th = M(cap(3.2, 6), suit); th.position.y = -5.9; hip.add(th);
            const skirt = M(new THREE.BoxGeometry(5.6, 6, 6.6), armor); skirt.position.set(s * 0.8, -3.2, 0); hip.add(skirt);
            const kn = G(hip, 0, -11.7, 0);
            const pad = M(new THREE.SphereGeometry(3.4, 12, 10), armorDark); pad.position.z = 2.2; kn.add(pad);
            const shin = M(cap(2.8, 6), armor); shin.position.y = -6; kn.add(shin);
            const ank = G(kn, 0, -11.6, 0);
            const foot = M(new THREE.BoxGeometry(6.4, 3.6, 11), suit); foot.position.set(0, -1.3, 2.8); ank.add(foot);
            const toe = M(new THREE.BoxGeometry(6.6, 3.4, 4.2), trim); toe.position.set(0, -1.4, 6.9); ank.add(toe);
            const sole = M(new THREE.BoxGeometry(6.5, 0.8, 10.6), glow); sole.position.set(0, -3.1, 2.8); ank.add(sole);
            return { hip, kn, ank };
        };
        this.legR = makeLeg(1);
        this.legL = makeLeg(-1);

        this.#bodyExtras(L, { M, G, armor, armorDark, suit, trim, glow, cap, trailer });
        this._ctx = { M, G, armor, armorDark, suit, trim, glow, cap, trailer };

        // blade of light, held in the right hand
        const wr = this.armR.wr;
        this.bladeG = G(wr, 0, 0, 0);
        const hilt = M(new THREE.CylinderGeometry(1.15, 1.35, 7.6, 10), trim); hilt.position.y = -3.4; this.bladeG.add(hilt);
        const guard = M(new THREE.BoxGeometry(6.2, 1.1, 2), trim); guard.position.y = -7.2; this.bladeG.add(guard);
        this.blade = G(this.bladeG, 0, -7.8, 0);
        const cCol = new THREE.Color(0xffffff).multiplyScalar(2.4);
        const core = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1, 0.7), new THREE.MeshBasicMaterial({ color: cCol, toneMapped: false }));
        core.position.y = -0.5; this.blade.add(core);
        const outer = new THREE.Mesh(new THREE.BoxGeometry(5, 1, 2.4), new THREE.MeshBasicMaterial({
            color: base.clone().multiplyScalar(2.2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        }));
        outer.position.y = -0.5; this.blade.add(outer);
        this.bladeTipM = G(this.blade, 0, -1, 0);
        this.bladeBaseM = G(this.blade, 0, 0, 0);
        this.bladeG.visible = false;
        this.bladeParts = [hilt, guard, core, outer];
        if (L.weapon === 'blade') {                                                  // lightsaber: an emitter ring, a pommel cap, a brighter core and a wide glow in his colour
            const em = M(new THREE.CylinderGeometry(1.9, 1.5, 1.6, 10), trim); em.position.y = -7.6; this.bladeG.add(em);
            const pm = M(new THREE.SphereGeometry(1.5, 8, 6), trim); pm.position.y = 0.4; this.bladeG.add(pm);
            const halo = new THREE.Mesh(new THREE.BoxGeometry(8, 1, 4.4), new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(1.6), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
            halo.position.y = -0.5; this.blade.add(halo);
            this.bladeParts.push(em, pm, halo);
        }
        this.bladeCore = core; this.bladeOuter = outer;
        this.#weaponStyle(L, { M, G, trim, glow, hilt, guard, core, outer });
        // firestick: lives in the right hand, so it follows every arm swing (and drags a little behind it)
        this.stickG = G(wr, 0, 0, 0);
        this.stickG.visible = false;
        const wood = M(new THREE.CylinderGeometry(1.5, 1.9, 1, 8), this.#mat(0x7c4a21, { rough: 0.85 })); wood.name = 'wood'; this.stickG.add(wood);
        const wrap = M(new THREE.CylinderGeometry(2.2, 2.2, 6, 8), this.#mat(0x1f2937, { rough: 0.7 })); this.stickG.add(wrap);
        const fl = G(this.stickG, 0, 0, 0);
        const fo = new THREE.Mesh(new THREE.ConeGeometry(6.2, 17, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color('#f97316').multiplyScalar(2), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        fo.rotation.x = Math.PI; fo.position.y = -8; fl.add(fo);
        const fi = new THREE.Mesh(new THREE.ConeGeometry(3, 11, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde047').multiplyScalar(2.4), transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
        fi.rotation.x = Math.PI; fi.position.y = -5; fl.add(fi);
        this.stickFlame = fl; this.stickWood = wood; this.stickWrap = wrap; this.stickK = 0; this.stickRot = -2.1;
        this.fistMarkR = G(this.armR.wr, 0, -3, 0);
        this.fistMarkL = G(this.armL.wr, 0, -3, 0);
    }

    /** back / body props per character */
    #bodyExtras(L, { M, G, armor, armorDark, suit, trim, glow, cap, trailer }) {
        const torso = this.torso;
        const X = {
            shieldback: () => {
                const sh = M(new THREE.CylinderGeometry(11, 11, 2.4, 6), armorDark); sh.rotation.x = Math.PI / 2; sh.position.set(0, 10.5, -9.6); torso.add(sh);
                const em = M(new THREE.CylinderGeometry(5, 5, 2.8, 6), glow); em.rotation.x = Math.PI / 2; em.position.set(0, 10.5, -10); torso.add(em);
                for (const sd of [-1, 1]) { const p = M(new THREE.SphereGeometry(6.4, 12, 10), armor); p.scale.set(1, 0.8, 1); p.position.set(sd * 12.6, 15, 0); torso.add(p); }
            },
            scarf: () => { trailer(torso, 4.6, 24, 0, 16, -4, glow, 'scarf'); trailer(torso, 3.6, 18, 3, 16, -4.5, trim, 'scarf'); },
            sash: () => {
                const sa = M(new THREE.BoxGeometry(17, 3, 12), glow); sa.position.set(0, 3.8, 0); this.pelvis.add(sa);
                trailer(this.pelvis, 3.4, 14, 5, 3, 6, glow, 'sash');
            },
            staffback: () => {
                const st = M(new THREE.CylinderGeometry(0.9, 0.9, 40, 8), trim); st.rotation.z = 0.5; st.position.set(0, 10, -8); torso.add(st);
                const orb = M(new THREE.SphereGeometry(2.6, 12, 10), glow); orb.position.set(-9, 29, -8); torso.add(orb);
            },
            bolt: () => {
                const b = M(new THREE.BoxGeometry(2.2, 9, 1.2), glow); b.position.set(0.8, 10.5, 7.8); b.rotation.z = 0.5; torso.add(b);
                for (const sd of [-1, 1]) { const br = M(new THREE.CylinderGeometry(3.2, 3.2, 4, 10), glow); br.position.set(sd * 11, 2, 0); torso.add(br); }
            },
            cape: () => {
                const cp = trailer(torso, 15, 30, 0, 17, -8.5, suit, 'cape');
                for (const sd of [-1, 1]) { const dg = M(new THREE.BoxGeometry(1.2, 8, 1.8), trim); dg.position.set(sd * 6, -2, 6); dg.rotation.z = sd * 0.9; this.pelvis.add(dg); }
            },
            rocks: () => {
                for (const sd of [-1, 1]) {
                    const big = M(new THREE.DodecahedronGeometry(7.4, 0), armorDark); big.position.set(sd * 14, 15, 0); big.rotation.set(sd, 0.6, 0); torso.add(big);
                    const sm = M(new THREE.DodecahedronGeometry(3.6, 0), armor); sm.position.set(sd * 6, 11, 7.4); torso.add(sm);
                }
                const cr = M(new THREE.DodecahedronGeometry(3.4, 0), glow); cr.position.set(0, 10.5, 7.6); torso.add(cr);
            },
        };
        if (X[L.extra]) X[L.extra]();
        if (L.anim === 'heavy' || L.anim === 'palm' || L.anim === 'kick' || L.anim === 'rush') {
            for (const arm of [this.armR, this.armL]) {         // bigger / glowing fists for the bare-handed (and heavy) styles
                const g = M(new THREE.SphereGeometry(L.anim === 'heavy' ? 5.2 : 4, 12, 10), glow); g.position.y = -3; arm.wr.add(g);
            }
        }
        if (L.anim === 'kick' || L.anim === 'rush') {
            for (const leg of [this.legR, this.legL]) { const g = M(new THREE.SphereGeometry(3.6, 10, 8), glow); g.position.set(0, -2, 4); leg.ank.add(g); }
        }
    }

    /** how the held weapon looks per character (hitbox stays the same) */
    #weaponStyle(L, { M, G, trim, glow, hilt, guard, core, outer }) {
        const w = L.weapon;
        this.weaponStyle = w;
        if (w === 'slab') { outer.scale.x = 3.2; core.scale.x = 2.4; guard.scale.x = 2.6; outer.scale.z = 1.8; }
        else if (w === 'staff') { outer.scale.x = 0.5; core.scale.x = 0.8; hilt.scale.y = 1.8; const orb = M(new THREE.SphereGeometry(3.2, 12, 10), glow); orb.position.y = -2; this.blade.add(orb); this.staffOrb = orb; }
        else if (w === 'dagger') { outer.scale.x = 0.6; core.scale.x = 0.7; guard.scale.x = 0.8; }
        else if (w === 'fist') { for (const m of [hilt, guard, core, outer]) m.userData.hide = true; }
    }

    /** per-character melee animation (same hitboxes: only the arms, legs and torso move differently) */
    #charAnim(atk) {
        const an = this.charLook.anim;
        if (an === 'sword') return;
        const o = atk.o, k = atk.kind, g = (v, d = 0) => (v === undefined ? d : v);
        const side = k === 'SIDE_LEFT' || k === 'SIDE_RIGHT';
        if (an === 'kick') {                                  // Zephyr: spins and kicks
            if (k === 'JAB') { o.rHx = 78; o.lHx = -34; o.rK = 8; o.lK = 30; o.rSx = 104; o.lSx = 104; o.rSz = 40; o.lSz = 40; }
            else if (side) { o.rHx = 104 * (atk.swing || 0); o.rK = 14; o.rSx = 36; o.lSx = 52; o.lHx = -14; o.torsoY = g(o.torsoY) * 0.4; }
            else if (k === 'UP') { o.rHx = 165 * (atk.sw || 0); o.rK = 4; o.rSx = 30; o.lSx = 40; o.lHx = 0; }
        } else if (an === 'palm') {                            // Ember: two-handed palm strikes
            if (k === 'JAB' || k === 'UP' || side) { o.lSx = g(o.rSx); o.lE = g(o.rE, 6); o.lSz = g(o.rSz, 10); }
        } else if (an === 'rush') {                            // Volt: flurries
            if (side || k === 'JAB') { const fl = Math.sin(atk.u * 36) * 30 * atk.w; o.rSx = g(o.rSx) + fl; o.lSx = g(o.rSx) - 2 * fl; o.rE = 6; o.lE = 6; }
            else if (k === 'UP') { o.lSx = g(o.rSx) - 20; }
            else if (k === 'DOWN') { const st = Math.sin(atk.u * 30) * 24 * (atk.st || 0); o.rHx = g(o.rHx) + st; o.lHx = g(o.lHx) - st; }
        } else if (an === 'dagger') {                          // Umbra: crossing slashes with both hands
            if (side) { o.lSx = 150 * (atk.swing || 0) + 20; o.lSz = -20; o.lE = 12; o.rSz = 30 * (atk.swing || 0); }
            else if (k === 'UP' || k === 'JAB') { o.lSx = g(o.rSx) * 0.7; o.lE = 8; }
        } else if (an === 'staff') {                           // Tide: two-handed staff
            if (k !== 'DOWN') { o.lSx = g(o.rSx) * 0.8; o.lE = g(o.rE) + 14; o.lSz = 14; }
        } else if (an === 'heavy') {                           // Bulwark / Terra: slow wind-up, two-handed weight
            o.lSx = g(o.rSx, g(o.lSx)); o.lE = g(o.rE, g(o.lE)); o.dy = g(o.dy) - 2.5 * atk.w; o.fwd = g(o.fwd) + 4 * atk.w;
            o.lean = g(o.lean) * 1.4; if (o.torsoY !== undefined) o.torsoY *= 1.3;
        }
    }

    #buildExtras() {
        const base = this.baseColor;
        const f = this.f;

        // shield bubble (fresnel + hex-ish rings)
        this.shield = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), new THREE.ShaderMaterial({
            transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, toneMapped: false,
            uniforms: { uColor: { value: new THREE.Color('#67e8f9') }, uT: { value: 0 }, uPow: { value: 1 } },
            vertexShader: `varying vec3 vN; varying vec3 vV; varying vec3 vP;
                void main(){ vP = position; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
            fragmentShader: `uniform vec3 uColor; uniform float uT; uniform float uPow; varying vec3 vN; varying vec3 vV; varying vec3 vP;
                void main(){
                    float fr = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 1.6);
                    float lat = abs(sin(vP.y * 9.0 + uT * 1.5)); float lon = abs(sin(atan(vP.z, vP.x) * 6.0 + uT));
                    float grid = smoothstep(0.88, 1.0, max(lat, lon));
                    float a = (0.42 + fr * 0.45 + grid * 0.28) * uPow;
                    gl_FragColor = vec4(uColor, clamp(a, 0.0, 0.92));
                }`,
        }));
        this.shield.userData.keepLod = true;
        this.shield.layers.set(0);
        this.shield.visible = false; this.shield.renderOrder = 8; this.root.add(this.shield);

        // dash aura
        this.aura = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshBasicMaterial({
            color: base.clone().multiplyScalar(1.8), transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
        }));
        this.aura.scale.set(15, 15, 40); this.aura.position.z = -9; this.aura.visible = false; this.aura.renderOrder = 7;
        this.tilt.add(this.aura);

        // grabbed highlight (the original drew a red rectangle around a grabbed fighter)
        const gb = new THREE.Mesh(new THREE.BoxGeometry(68, 92, 34), new THREE.MeshBasicMaterial({
            color: 0xef4444, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
        }));
        gb.add(new THREE.LineSegments(new THREE.EdgesGeometry(gb.geometry), new THREE.LineBasicMaterial({ color: 0xff6b6b, toneMapped: false })));
        gb.visible = false; this.grabBox = gb; this.root.add(gb);

        // status labels + dizzy stars + name tag
        const label = (text, color) => {
            const c = document.createElement('canvas'); c.width = 256; c.height = 64;
            const g = c.getContext('2d');
            g.font = '700 30px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.shadowColor = color; g.shadowBlur = 12; g.fillStyle = color; g.fillText(text, 128, 34);
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
            s.scale.set(64, 16, 1); s.position.y = 52; s.visible = false; s.renderOrder = 20;
            this.root.add(s); return s;
        };
        this.lblHang = label('HANGING', '#38bdf8');
        this.lblStun = label('STUNNED', '#f43f5e');
        // name tag (3x size, black box + colored border matching the text) — texture rebuilt when name/color change
        this._nameKey = '';
        this.lblName = (() => {
            const c = document.createElement('canvas'); c.width = 768; c.height = 128;
            const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
            const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, toneMapped: false }));
            s.scale.set(270, 45, 1); s.position.y = 72; s.visible = false; s.renderOrder = 21;
            s.userData.canvas = c;
            this.root.add(s);
            return s;
        })();
        this.stars = new THREE.Group(); this.stars.position.y = 44; this.root.add(this.stars);
        const starMat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#facc15').multiplyScalar(1.7), toneMapped: false });
        for (let i = 0; i < 3; i++) {
            const st = new THREE.Mesh(new THREE.OctahedronGeometry(2.6, 0), starMat);
            st.userData.i = i; this.stars.add(st);
        }
        this.stars.visible = false;

        // soft light that follows the fighter so the stage picks up its colour
        if (this.useLight) {
            this.light = new THREE.PointLight(base.clone(), 2.5e4, 420, 2);
            this.light.position.set(0, 10, 70);
            this.root.add(this.light);
        }

        // ground contact shadow disc (cheap & always visible, independent of the shadow map)
        const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24), new THREE.MeshBasicMaterial({
            color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, toneMapped: false,
        }));
        blob.rotation.x = -Math.PI / 2; blob.visible = false; blob.renderOrder = 2;
        this.blob = blob; this.scene.add(blob);
    }

    // ============================================================ pose logic
    /** Compute the locomotion/state pose for this frame (to be smoothed). */
    #statePose(dt, alpha) {
        const f = this.f;
        const p = newPose();
        const t = this.t;
        const speedX = Math.abs(f.vx);
        const playing = S.gameState === 'playing' || S.gameState === 'countdown' || !!S.demo || !!S.replay;      // a replay plays every animation as if live
        this.visFacing = f.facing;
        this.pose_special = null;
        if (this.decor && this.decor.drill) {                                  // the Driller's drill: 2x by default, 4x at the end of Drill Break; Side-F charging grows it to 3x that, spins it faster and turns it blue
            const sx = f.char === 'driller' ? f.sx : null, ch = sx && (sx.k === 'dcharge' || sx.k === 'dash') ? (sx.c || 0) : 0, big = f.char === 'driller' && f.dBig > 0 ? f.dSz : 1;
            const mel = f.char === 'driller' && f.attackTimer > 0 && f.zv && !(f.zv === 'DG' && f.grounded), thr = mel ? Math.sin(Math.PI * Math.min(1, ((f.atkN ? (f.atkN - f.attackTimer) / f.atkN : 0.5) * 1.15))) : 0;
            const fd = f.char === 'driller' && S.fin && S.fin.f === f && S.fin.kind === 'drill' && (S.fin.ph === 'speak' || S.fin.ph === 'free' || S.fin.ph === 'dash');
            const dsh = sx && sx.k === 'dash' ? Math.min(1, (sx.t || 0) / 5) : 0;
            const want = Math.max(1 + 2 * ch, big);
            this._dsc = this._dsc || 1; this._dsc += (want - this._dsc) * Math.min(1, dt * 14); this.decor.drill.scale.setScalar(2 * this._dsc);
            const off = mel ? 0 : dsh * 46 + (sx && sx.k === 'dcharge' ? -12 : 0);                   // a real thrust: the drill slides out along its own axis (pulled back first while charging), it is not scaled up
            this._doff = (this._doff || 0) + (off - (this._doff || 0)) * Math.min(1, dt * 30); this.decor.drill.position.y = -4 - this._doff;
            this.decor.drill.visible = !fd;                                                                  // the finisher's drill is its own effect
            const evo = f.char === 'driller' && f.dEvo && f.dBig > 0 ? Math.min(1, (f.dSz - 1) / 7) : 0, dgp = f.char === 'driller' && f.zv === 'DG' && f.attackTimer > 0 && f.grounded;
            const spin = this.decor.spin.find(q => q.g === this.decor.drill); if (spin) spin.sp = dgp ? 85 : mel && (f.zv === 'H' || f.zv === 'T') ? 95 : 9 + 70 * Math.max(ch, evo * 1.2, thr, dsh);
            const blue = ch >= 0.95, wv = this.decor.wind, wk = Math.max(ch, evo, thr * 0.9, dsh * 0.9, f.char === 'driller' && f.attackTimer > 0 && f.zv ? 0.9 : 0);
            if (f.char === 'driller') {                                                    // the same helix of wind winds round both legs during the drop kick
                if (!this._lw) {
                    const pts = []; for (let i = 0; i <= 36; i++) { const k = i / 36, ang = k * Math.PI * 5, r = 6.4 - k * 1.6; pts.push(new THREE.Vector3(Math.cos(ang) * r, -1 - k * 23, Math.sin(ang) * r)); }
                    const geo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 36, 0.95, 6, false), mat = new THREE.MeshBasicMaterial({ color: new THREE.Color('#fde68a').multiplyScalar(1.6), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
                    this._lw = [this.legR.hip, this.legL.hip].map((h) => { const g = new THREE.Group(); g.add(new THREE.Mesh(geo, mat)); g.visible = false; h.add(g); return g; }); this._lwMat = mat;
                }
                const kk = f.zv === 'K' && f.attackTimer > 0 && !(f.fin) ? 1 : 0;
                for (const g of this._lw) { g.visible = kk > 0; g.rotation.y += dt * 70; } this._lwMat.opacity = kk * 0.95;
            }
            if (wv) { wv.visible = wk > 0.05; wv.rotation.y += dt * (6 + 60 * wk); this.decor.windMat.opacity = Math.min(1, wk * 1.4); }
            if (this.decor.drillTint) for (const mt of this.decor.drillTint) mt.color.set(evo > 0.02 ? new THREE.Color('#fbbf24').lerp(new THREE.Color('#22c55e'), Math.min(1, 0.35 + evo * 0.9)) : new THREE.Color(blue ? '#38bdf8' : '#fbbf24'));
        }

        // ---- non-playing screens: hover idle (menu only, not the live showcase)
        if (!playing && S.gameState !== 'gameover') {
            const b = Math.sin(t * 2.4);
            p.dy = b * 1.2; p.rSx = 22 + b * 4; p.lSx = 22 - b * 4; p.rSz = 18; p.lSz = 18; p.rE = 35; p.lE = 35;
            p.rHx = 10; p.lHx = -6; p.rK = 22; p.lK = 14; p.lean = 3; p.headX = -3;
            return p;
        }
        if (S.gameState === 'gameover' && !S.replay) {
            const won = S.winnerSlots && S.winnerSlots.length ? S.winnerSlots.includes(f.slot) : f.stocks > 0;
            if (!won && S.vic) { const b = Math.sin(t * 1.6); p.dy = -5 + b * 0.8; p.lean = 20; p.headX = 26; p.rSx = 8; p.lSx = 8; p.rSz = 14; p.lSz = 14; p.rE = 18; p.lE = 18; p.rK = 34; p.lK = 34; p.rHx = 0; p.lHx = 0; return p; }
            const vt = S.vic ? (performance.now() - S.vic.t0) / 1000 : 99, sm = (x) => Math.max(0, Math.min(1, x)), ez = (x) => sm(x) * sm(x) * (3 - 2 * sm(x));
            if (won && f.char === 'ember' && S.vic) {      // tries to stand holding up a hand, wobbles, falls on his back, and lies there with the fist still up
                const up = ez(vt / 0.9), fall = ez((vt - 1.4) / 0.5);
                p.rSx = 172 * up; p.rSz = 10; p.rE = 6; p.lSx = 14; p.lSz = 26; p.lE = 20;
                p.dy = 10 * (1 - up) - 20 * fall; p.lean = -Math.sin(vt * 9) * 6 * (1 - fall) * up - 84 * fall; p.headX = -10 * fall; p.rK = 30 - 22 * fall; p.lK = 24 - 18 * fall; p.torsoX = -30 * fall;
                if (fall > 0.95) { p.rSx = 172; p.rSz = 8 + Math.sin(vt * 3) * 2; p.rE = 4; p.lSx = 40; p.lSz = 40; p.lE = 30; }
                return p;
            }
            if (won && f.char === 'driller' && S.vic) {     // one arm straight up, finger pointing at the sky, the other hand on his hip
                const up = ez(vt / 0.5), b = Math.sin(vt * 2.2);
                p.rSx = 178 * up; p.rSz = 4; p.rE = 2; p.lSx = 30; p.lSz = 34; p.lE = 100; p.lean = -6 * up; p.headX = -22 * up; p.dy = b * 0.8; p.rHx = 4; p.lHx = -4; p.rK = 6; p.lK = 6;
                return p;
            }
            if (won && S.vic && ['luminent', 'zephyr', 'bulwark', 'terra', 'tide', 'umbra', 'volt'].includes(f.char)) {      // one victory animation each
                const e1 = ez(vt / 0.45), b = Math.sin(vt * 7), w = Math.sin(vt * 2.2);
                switch (f.char) {
                    case 'luminent': {          // a happy hop with both arms up, waving
                        const hop = Math.abs(Math.sin(vt * 5)); p.dy = hop * 9; p.rSx = 172 * e1 + b * 6; p.lSx = 172 * e1 - b * 6; p.rSz = 22; p.lSz = 22; p.rE = 10; p.lE = 10; p.rK = 10 + 26 * (1 - hop); p.lK = 10 + 26 * (1 - hop); p.headX = -10; p.lean = -4; p.torsoY = Math.sin(vt * 3) * 12; break;
                    }
                    case 'zephyr': {            // leaning back, one hand behind his head, a foot tapping
                        p.rSx = 170 * e1; p.rSz = 28; p.rE = 150 * e1; p.lSx = 20; p.lSz = 20; p.lE = 20; p.lean = -14 * e1; p.headX = -16 * e1; p.dy = 2; p.rK = 4; p.lK = 10 + Math.max(0, Math.sin(vt * 9)) * 26; p.torsoY = 10 * e1; break;
                    }
                    case 'bulwark': {           // a knight's salute: a fist to the chest, standing tall, a slow nod
                        p.rSx = 120 * e1; p.rSz = 4; p.rE = 140 * e1; p.lSx = 12; p.lSz = 10; p.lE = 8; p.lean = -2; p.headX = -6 + 8 * Math.max(0, Math.sin(vt * 1.6)) * e1; p.dy = 0; p.rK = 2; p.lK = 2; break;
                    }
                    case 'terra': {             // arms crossed over a wide, planted stance
                        p.rSx = 64 * e1; p.lSx = 64 * e1; p.rSz = 26; p.lSz = 26; p.rE = 128 * e1; p.lE = 128 * e1; p.rHx = 8; p.lHx = -8; p.rK = 6; p.lK = 6; p.lean = -3; p.headX = -4; p.dy = -1; break;
                    }
                    case 'tide': {              // arms out wide, swaying like a wave
                        p.rSx = 96 * e1; p.lSx = 96 * e1; p.rSz = 80 + w * 14; p.lSz = 80 - w * 14; p.rE = 6; p.lE = 6; p.lean = w * 10; p.roll = w * 6; p.headX = -8; p.dy = Math.sin(vt * 2.2) * 2; p.rK = 8; p.lK = 8; break;
                    }
                    case 'umbra': {             // a deep theatrical bow with a flourish, then up with the arm still sweeping
                        const bow = 1 - ez((vt - 1.6) / 0.5); p.lean = (46 * ez(vt / 0.5)) * bow; p.headX = 20 * bow; p.rSx = 110 * e1; p.rSz = 60; p.rE = 20; p.lSx = 10; p.lSz = 8; p.lE = 90; p.rK = 4; p.lK = 4; p.dy = 0; break;
                    }
                    case 'volt': {              // fists pumping, bouncing on the spot
                        p.dy = Math.abs(Math.sin(vt * 11)) * 5; p.rSx = 140 + Math.sin(vt * 11) * 34; p.lSx = 140 - Math.sin(vt * 11) * 34; p.rSz = 14; p.lSz = 14; p.rE = 90; p.lE = 90; p.rK = 18; p.lK = 18; p.headX = -6; p.torsoY = Math.sin(vt * 5.5) * 8; break;
                    }
                }
                return p;
            }
            if (won) { // victory pose
                const b = Math.sin(t * 7);
                p.dy = Math.abs(b) * 2.5; p.rSx = 172 + b * 6; p.lSx = 150 - b * 8; p.rSz = 18; p.lSz = 28; p.rE = 12; p.lE = 40;
                p.lean = -4; p.headX = -10; p.torsoY = Math.sin(t * 3) * 10; p.rHx = 6; p.lHx = -6; p.rK = 12; p.lK = 8;
            }
            return p;
        }

        // ---- special states, in the same priority the simulation uses
        if (f.sprawl && f.clashStunTimer > 0) {               // Piercing the Heavens: knocked onto their back, arms and legs out, until they can get up
            p.dy = -8; p.lean = -84; p.headX = -28; p.rSx = 70; p.lSx = 70; p.rE = 40; p.lE = 40; p.rSz = 46; p.lSz = 46; p.rK = 8; p.lK = 4; p.rHx = 14; p.lHx = -14; p.torsoX = -30;
            return p;
        }
        if (f.clashStunTimer > 0) {
            const sh = Math.sin(t * 60) * 2;
            p.dy = -2 + sh * 0.4; p.lean = 18; p.headX = 22; p.rSx = 120; p.lSx = 120; p.rE = 130; p.lE = 130; p.rSz = 20; p.lSz = 20;
            p.rK = 40; p.lK = 40; p.rHx = 20; p.lHx = 20; p.twist = sh * 3; p.torsoX = 14;
            return p;
        }
        if (f.dizzyTimer > 0) {
            const w = t * 6;
            p.dy = -1.5; p.lean = Math.sin(w) * 14; p.roll = Math.cos(w * 0.9) * 10; p.headZ = Math.sin(w * 1.3) * 22; p.headX = 14;
            p.rSx = 12 + Math.sin(w) * 18; p.lSx = 12 - Math.sin(w) * 18; p.rSz = 28; p.lSz = 28; p.rE = 28; p.lE = 28;
            p.rK = 26; p.lK = 26; p.rHx = Math.sin(w) * 10; p.lHx = -Math.sin(w) * 10;
            return p;
        }
        if (f.isHanging) {
            this.visFacing = -f.hangSide;
            const sw = Math.sin(t * 2.2);
            p.dy = -2; p.rSx = 150; p.lSx = 150; p.rSz = 12; p.lSz = 12; p.rE = 62; p.lE = 62; p.lean = 8; p.headX = -18;
            p.rHx = 14 + sw * 4; p.lHx = 6 - sw * 4; p.rK = 38; p.lK = 22; p.torsoX = 6;
            return p;
        }
        if (f.isRolling) {
            const u = 1 - f.rollTimer / (f.rollTotal || 20);
            p.spin = 360 * smooth(u) * 1.0; p.dy = -4; p.rSx = 95; p.lSx = 95; p.rE = 125; p.lE = 125; p.rSz = 6; p.lSz = 6;
            p.rHx = 100; p.lHx = 100; p.rK = 125; p.lK = 125; p.headX = 38; p.torsoX = 40; p.aura = 0.5;
            return p;
        }
        if (f.grabbedBy && f.grabbedBy.gripT > 0 && !(f.grabbedBy.throwU > 0)) {     // Ember's leg-grip: dangled by the ankle and swung over his head
            const g = f.grabbedBy, u = Math.max(0, Math.min(1, 1 - (g.gripT - 18) / 12)), th = Math.PI - u * (Math.PI + 0.25), sw = Math.sin(t * 22);
            const rx = g.facing * Math.cos(th), ry = Math.sin(th);
            this.visFacing = f.facing;
            p.pitch = Math.atan2(-rx, ry) / D2R;
            p.rSx = 150 + sw * 14; p.lSx = 150 - sw * 14; p.rSz = 30; p.lSz = 30; p.rE = 20; p.lE = 20; p.rHx = 4; p.lHx = 18; p.rK = 10; p.lK = 40; p.headX = 14;
            return p;
        }
        if (f.grabHolding && f.throwU > 0) {              // throw wind-up: up = front flip, side = spin round, down = half front flip
            const u = smooth(f.throwU), k = f.throwKind;
            p.rSx = 150; p.lSx = 150; p.rE = 20; p.lE = 20; p.rSz = 8; p.lSz = 8; p.rK = 40; p.lK = 40; p.rHx = 20; p.lHx = 20; p.aura = f.gripMode ? 0.7 : 0.3;
            if (k === 'up') p.spin = 360 * u; else if (k === 'down') p.spin = 180 * u; else p.twist = 360 * u;
            if (k !== 'side') p.dy = -4 * Math.sin(Math.PI * u) - 3;
            return p;
        }
        if (f.gripT > 0 && f.grabHolding) {              // the thrower: one hand on the ankle, the arm sweeping the foe up and over
            const u = 1 - f.gripT / 30, a = Math.sin(Math.PI * u);
            p.rSx = lerp(40, 175, smooth(seg(u, 0, 0.5))) - 40 * smooth(seg(u, 0.7, 1)); p.lSx = lerp(40, 160, smooth(seg(u, 0, 0.5))) - 30 * smooth(seg(u, 0.7, 1));
            p.rE = 8; p.lE = 14; p.rSz = 6; p.lSz = 12;
            p.lean = lerp(-14, 14, u) ; p.fwd = 3 * a; p.dy = -3 - 2 * a; p.rK = 30; p.lK = 30; p.rHx = 16; p.lHx = -14; p.torsoY = lerp(-20, 25, u); p.aura = 0.5;
            return p;
        }
        if (f.grabbedBy) {
            const sw = Math.sin(t * 9);
            p.dy = -2; p.roll = sw * 8; p.headX = 20; p.headZ = sw * 12;
            p.rSx = 20; p.lSx = 20; p.rSz = 38 + sw * 10; p.lSz = 38 - sw * 10; p.rE = 20; p.lE = 20;
            p.rHx = 12 + sw * 8; p.lHx = 10 - sw * 8; p.rK = 22; p.lK = 28;
            return p;
        }
        if (f.grabHolding) {
            const wind = 1 - clamp01(f.grabTimer / 90);
            const pull = smooth(seg(wind, 0.7, 1));
            p.rSx = lerp(88, 40, pull); p.lSx = lerp(88, 40, pull); p.rE = lerp(80, 120, pull); p.lE = lerp(80, 120, pull);
            p.rSz = lerp(18, 8, pull); p.lSz = lerp(18, 8, pull); p.lean = 6 + pull * 6; p.dy = -2.5 - pull * 1.5;
            p.rK = 28; p.lK = 28; p.rHx = 18; p.lHx = -10; p.twist = pull * 18; p.torsoY = pull * 18;
            return p;
        }
        if (f.throwFxT > 0) {
            const u = 1 - f.throwFxT / 14;
            const w = smooth(seg(u, 0, 0.55));
            p.rSx = lerp(-35, 125, w); p.lSx = lerp(-35, 125, w); p.rE = lerp(55, 4, w); p.lE = lerp(55, 4, w);
            p.torsoY = lerp(35, -30, w); p.twist = lerp(20, -16, w); p.lean = lerp(-6, 16, w); p.fwd = 4 * w;
            p.rHx = 28 * w; p.lHx = -16 * w; p.rK = 16; p.lK = 22;
            return p;
        }
        // ---- F specials
        if (f.freezeTimer > 0) {                       // getting up after a headbutt
            const u = 1 - f.freezeTimer / 18;
            const c = 1 - smooth(u);
            p.dy = -6 * c; p.rK = 100 * c; p.lK = 100 * c; p.rHx = 74 * c; p.lHx = 74 * c;
            p.rSx = 30 + 70 * c; p.lSx = 30 + 70 * c; p.rE = 20 + 30 * c; p.lE = 20 + 30 * c; p.rSz = 20; p.lSz = 20;
            p.lean = 22 * c; p.headX = 14 * c; p.torsoX = 10 * c;
            return p;
        }
        if (f.sx && f.sx.k === 'rocket' && f.char === 'ember') {      // Ember's Phoenix Dash: no spinning, he rides three rocket boosters like a jetpack (Diddy Kong)
            this.visFacing = f.facing;
            p.dy = -3 + Math.sin(t * 30) * 1.2; p.rSx = -24; p.lSx = -30; p.rSz = 14; p.lSz = 14; p.rE = 10; p.lE = 14;
            p.rK = 26; p.lK = 40; p.rHx = -8; p.lHx = -12; p.headX = 6; p.lean = 10 + Math.sin(t * 22) * 2; p.aura = 1;
            return p;
        }
        if (f.char === 'driller' && S.fin && S.fin.f === f && S.fin.kind === 'drill' && S.fin.ph === 'dash') {      // the finisher dash: he pulls back, then holds the drill up in front of him, tilted toward the aim (not covering him)
            const pb = (S.fin.d || 0) < 14, an = S.fin.ang || 0;
            p.dy = -2; p.rSx = pb ? 150 : 92 - 84 * Math.sin(an) * 0.75; p.rSz = 4; p.rE = 0; p.lSx = 28; p.lSz = 30; p.lE = 70; p.lean = pb ? -22 : 14; p.headX = pb ? -8 : 0; p.rK = pb ? 30 : 20; p.lK = 14; p.aura = 0.9;
            return p;
        }
        if (f.char === 'driller' && f.sx && f.sx.k === 'dcharge') {      // charging Drill Break: braced, the drill held out in front and shaking
            const c = f.sx.c || 0;
            p.dy = -6 - 3 * c; p.rSx = 70; p.rSz = 4; p.rE = 20; p.lSx = 30; p.lSz = 30; p.lE = 80; p.lean = -6 - 8 * c; p.rK = 34; p.lK = 18; p.twist = Math.sin(performance.now() / 18) * 4 * c; p.aura = 0.5 + 0.5 * c;
            return p;
        }
        if (f.char === 'driller' && ((f.sx && f.sx.k === 'evolve') || (S.fin && S.fin.f === f && S.fin.kind === 'drill' && (S.fin.ph === 'free' || S.fin.ph === 'speak')))) {      // Evolve: pointing straight up while the drill spins and spins, wind swirling round it
            p.dy = -2; p.rSx = 176; p.rSz = 4; p.rE = 0; p.lSx = 28; p.lSz = 30; p.lE = 70; p.lean = -4; p.headX = -10; p.rK = 14; p.lK = 14; p.aura = 0.8 + 0.2 * Math.sin(performance.now() / 70);
            return p;
        }
        if (f.char === 'driller' && f.sx && f.sx.k === 'dash') {      // Drill Break: the drill thrust straight out in front for the whole dash
            p.dy = -2; p.rSx = 92; p.rSz = 2; p.rE = 0; p.lSx = 25; p.lSz = 30; p.lE = 70; p.lean = 24; p.headX = 2; p.rK = 34; p.lK = 10; p.aura = 0.6; p.torsoX = 6;
            return p;
        }
        if (f.char === 'driller' && f.specialKind === 'SPIRAL') {         // Piercing the Heavens: a rising uppercut, the drill straight up
            const e = Math.min(1, f.specialT / 7);
            p.dy = -3; p.rSx = 50 + 125 * e; p.rSz = 4; p.rE = 4; p.lSx = 40; p.lSz = 34; p.lE = 80; p.lean = 8 - 22 * e; p.headX = -12 * e; p.rK = 10; p.lK = 24; p.aura = 0.8;
            return p;
        }
        if (f.specialKind === 'SPIRAL' && f.swordRide) {              // Bulwark's Up-F: riding the sword, no spinning
            this.visFacing = f.facing;
            p.dy = -2; p.rSx = 70; p.lSx = 70; p.rSz = 22; p.lSz = 22; p.rE = 8; p.lE = 8; p.rK = 6; p.lK = 6; p.headX = -2; p.aura = 0.6;
            return p;
        }
        if (f.specialKind === 'SPIRAL') {
            p.spin = f.specialT * 52; p.dy = -2; p.rSx = 172; p.lSx = 172; p.rSz = 8; p.lSz = 8; p.rE = 4; p.lE = 4;
            p.rHx = 8; p.lHx = -6; p.rK = 22; p.lK = 30; p.headX = -10; p.aura = 1; p.blade = 1;
            return p;
        }
        if (f.specialKind === 'SUPLEX') {                // backwards half backflip carrying the opponent round with you
            const ang = (f.suplexAng || 0) / D2R;
            p.spin = -ang; p.dy = -3; p.aura = 0.9;
            p.rSx = 172; p.lSx = 172; p.rSz = 10; p.lSz = 10; p.rE = 6; p.lE = 6; p.headX = -14; p.rHx = 38; p.lHx = 30; p.rK = 80; p.lK = 70;
            p.lean = f.suplexPhase === 'rise' ? -6 : 4;
            return p;
        }
        if (f.landFlipT > 0) {                          // finishing the backflip: roll on round to the feet
            const u = 1 - f.landFlipT / 12;
            p.spin = -(180 + 180 * smooth(u)); p.dy = -3; p.rK = 100; p.lK = 100; p.rHx = 80; p.lHx = 80; p.rSx = 70; p.lSx = 70; p.rE = 100; p.lE = 100;
            return p;
        }
        if (f.diving || f.specialKind === 'HEADBUTT') {
            this.visFacing = f.facing;
            p.pitch = this.#velPitch(); p.rSx = -30; p.lSx = -30; p.rSz = 8; p.lSz = 8; p.rE = 8; p.lE = 8;
            p.rHx = -6; p.lHx = -10; p.rK = 12; p.lK = 18; p.headX = 24; p.lean = 6; p.aura = 1;
            return p;
        }
        if (f.sx && f.sx.k === 'thunder') {            // Volt's Enlightened: arms stretched out wide, hanging in the air
            this.visFacing = f.facing;
            p.dy = -6 + Math.sin(t * 9) * 1.5; p.rSx = 150; p.lSx = 150; p.rSz = 50; p.lSz = 50; p.rE = 4; p.lE = 4; p.rK = 14; p.lK = 20; p.headX = -6; p.lean = -2; p.aura = 1;
            return p;
        }
        if (f.sx && f.sx.k === 'roll') {               // Ember's fireball roll: curled up, then spinning along
            this.visFacing = f.sx.d;
            if (f.sx.ph === 'charge') { p.dy = -4; p.rSx = 100; p.lSx = 100; p.rE = 90; p.lE = 90; p.rK = 70; p.lK = 70; p.lean = 0; p.roll = 0; p.twist = 0; p.aura = 0; p.hide = 1; }
            else { p.spin = 0; p.rSx = 100; p.lSx = 100; p.rE = 100; p.lE = 100; p.rK = 110; p.lK = 110; p.rHx = 40; p.lHx = 40; p.aura = 0; p.hide = 1; }
            return p;
        }
        if (f.haltT > 0 && f.grounded && !f.hitstun) {   // Ember's Side-F slide: skids along the ground, legs out in front, leaning back with the arms thrown back for balance
            const e = smooth(seg(f.haltElapsed, 0, 5)) * (1 - 0.6 * smooth(seg(f.haltT, 8, 0)));
            p.dy = -15 * e; p.lean = -26 * e; p.torsoX = -8 * e; p.rHx = 84 * e; p.lHx = 74 * e; p.rHz = 3 + 5 * e; p.lHz = 3 + 7 * e; p.rK = 14 * e; p.lK = 24 * e;
            p.rSx = 8 - 30 * e; p.lSx = 8 - 40 * e; p.rSz = 10 + 40 * e; p.lSz = 10 + 46 * e; p.rE = 18 + 10 * e; p.lE = 18 + 10 * e; p.headX = -6 * e;
            p.aura = 0.15 * e;
            return p;
        }
        if (f.specialKind === 'CORE') {                // thrust the orb away
            const u = f.specialT / 24;
            const th = smooth(seg(u, 0, 0.22)) * (1 - smooth(seg(u, 0.5, 1)));
            p.rSx = 70 + 28 * th; p.lSx = 70 + 28 * th; p.rE = 60 - 56 * th; p.lE = 60 - 56 * th; p.rSz = 14; p.lSz = 14;
            p.lean = -6 + 14 * th; p.fwd = 5 * th; p.rK = 24; p.lK = 18; p.rHx = 14 * th; p.lHx = -10 * th; p.aura = 0.8 * (1 - u);
            return p;
        }
        if (f.charging || f.chargeFrames > 0) {         // cupping a growing orb: every other animation (walking, bobbing) stops
            const c = clamp01(f.chargeFrames / 63);
            const sh = Math.sin(t * 40) * 2 * c;
            p.dy = -3 - 2 * c; p.rSx = 84; p.lSx = 84; p.rE = 70; p.lE = 70; p.rSz = 14 - 8 * c; p.lSz = 14 - 8 * c;
            p.lean = -5; p.rK = 34; p.lK = 34; p.rHx = 20; p.lHx = -14; p.headX = 6; p.twist = sh; p.aura = 0.35 + 0.65 * c;
            return p;
        }

        if (f.isGrabDashing) {
            this.visFacing = Math.abs(f.vx) > 1 ? Math.sign(f.vx) : f.facing;
            p.pitch = this.#velPitch(); p.rSx = 168; p.lSx = 168; p.rSz = 10; p.lSz = 10; p.rE = 5; p.lE = 5; p.rSy = 0;
            p.rHx = -22; p.lHx = -14; p.rK = 10; p.lK = 16; p.headX = -22; p.lean = 6; p.aura = 1;
            return p;
        }
        if (f.backT > 0) {                              // knocked flat on the back (Bulwark's stab): falls over, lies still, then gets up (1 s)
            const u = 1 - f.backT / 60, down = smooth(seg(u, 0, 0.25)), up = smooth(seg(u, 0.8, 1)), lay = down * (1 - up);
            p.pitch = 90 * lay; p.dy = -9 * lay; p.rSx = 20 + 60 * lay; p.lSx = 20 + 60 * lay; p.rSz = 40 * lay; p.lSz = 40 * lay; p.rE = 20; p.lE = 20; p.rK = 10 * lay; p.lK = 10 * lay; p.headX = -10 * lay; p.lean = 0;
            return p;
        }
        if (f._sprawl && f.hitstun > 0) {                // knocked by Piercing the Heavens: no spinning, they fly (and fall) with their back toward the ground
            p.pitch = 78; p.dy = -8; p.rSx = 90; p.lSx = 90; p.rSz = 46; p.lSz = 46; p.rE = 30; p.lE = 30; p.rK = 12; p.lK = 6; p.headX = -24; p.rHx = 14; p.lHx = -14; p.tumbleRate = 0;
            return p;
        }
        if (f.hitstun > 0) {
            const sp = Math.hypot(f.vx, f.vy);
            const k = Math.sin(t * 28);
            p.dy = 0; p.rSx = 70 + k * 40; p.lSx = 40 - k * 40; p.rSz = 55; p.lSz = 55; p.rE = 40 + k * 20; p.lE = 40 - k * 20;
            p.rHx = 30 - k * 24; p.lHx = -10 + k * 24; p.rHz = 16; p.lHz = 16; p.rK = 30; p.lK = 30 + k * 10; p.headX = -20; p.lean = -12;
            p.tumbleRate = Math.min(26, 5 + sp * 0.8);
            return p;
        }
        if (f.isShielding) {
            p.dy = -4.2; p.lean = 9; p.rSx = 96; p.lSx = 96; p.rE = 112; p.lE = 112; p.rSz = -6; p.lSz = -6; p.rSy = 30; p.lSy = -30;
            p.rHx = 34; p.lHx = -12; p.rK = 56; p.lK = 44; p.rHz = 8; p.lHz = 10; p.headX = 10;
            return p;
        }

        // ---- up-rush: a backflip through the curved leap, then a dropkick straight down with the hands up
        if (f.rushK === 5) {                                      // recovering from the slam: a crouch, no stun effect
            p.rK = 78; p.lK = 78; p.rHx = 52; p.lHx = 52; p.rSx = 30; p.lSx = 30; p.pitch = -10; p.dy = -6; return p;
        }
        if (f.rushK === 3 || f.rushK === 4) {
            if (this._rk !== f.rushK) { this._rk = f.rushK; this._rkT = 0; } this._rkT += dt;
            if (f.rushK === 3) {
                const u = clamp01(this._rkT / 0.5), tuck = Math.sin(Math.min(1, u * 1.15) * Math.PI);
                p.spin = -360 * smooth(u); p.dy = -5 * tuck; p.aura = 0.4 * (1 - u);
                p.rK = 60 + 55 * tuck; p.lK = 60 + 55 * tuck; p.rHx = 30 + 60 * tuck; p.lHx = 30 + 60 * tuck; p.rSx = 70 + 40 * tuck; p.lSx = 70 + 40 * tuck; p.rE = 60 + 60 * tuck; p.lE = 60 + 60 * tuck;
            } else {
                const k = smooth(clamp01(this._rkT / 0.12));
                p.pitch = -62 * k; p.rSx = lerp(110, 172, k); p.lSx = lerp(110, 168, k); p.rSz = 14; p.lSz = 18; p.rE = 6; p.lE = 10;          // arms straight up, body slanted, feet leading
                p.rHx = lerp(30, 78, k); p.rK = lerp(60, 4, k); p.lHx = lerp(30, 24, k); p.lK = lerp(60, 70, k); p.headX = -6; p.aura = 0.5;
            }
            return p;
        } else this._rk = 0;
        // ---- grapple: reaching for the ball (head leans toward it), then hanging from the rope by one hand with the head toward the centre of the circle
        const gq0 = gpOf(f), gpB = gq0 ? gq0.b : (f._gpHold > 0 && f._gpNear ? f._gpNear : null);
        if (gpB && !f.grounded) {
            const ux = gpB.x - f.x, uy = gpB.y - f.y - 8, phi = Math.atan2(-ux, -uy) / D2R, sf0 = this.visFacing;
            const k = gq0 ? 1 : smooth(clamp01(f._gpHold / 12));                   // during the 0.2 s hold the lean eases in, so it never snaps
            p.pitch = phi * k * sf0;
            p.rSx = lerp(125, 176, k); p.rSz = lerp(28, 4, k); p.rE = lerp(20, 8, k);         // one hand up on the rope (along the body, toward the ball)
            p.lSx = lerp(118, 30, k); p.lSz = lerp(34, 40, k); p.lE = lerp(26, 40, k);       // the other arm trails
            p.rHx = lerp(52, -12, k); p.lHx = lerp(-12, 10, k); p.rK = lerp(78, 28, k); p.lK = lerp(34, 46, k);
            p.headX = lerp(-6, 8, k); p.lean = 0;
            return p;
        }
        // ---- ordinary movement
        if (!f.grounded) {
            const rise = clamp01((f.vy + 12) / 24); // 0 = rising fast (vy<0), 1 = falling fast
            p.rSx = lerp(125, 38, rise); p.lSx = lerp(118, 28, rise);
            p.rSz = lerp(28, 62, rise); p.lSz = lerp(34, 62, rise);
            p.rE = lerp(20, 14, rise); p.lE = lerp(26, 14, rise);
            p.rHx = lerp(52, 14, rise); p.lHx = lerp(-12, -8, rise);
            p.rK = lerp(78, 22, rise); p.lK = lerp(34, 18, rise);
            p.lean = lerp(-4, 6, rise); p.headX = lerp(-6, 4, rise);
            if (f.balloon && this.tugT < 0.5) {                       // extra balloon jump: hang from the string
                const u = this.tugT / 0.5, w = Math.sin(u * Math.PI);
                p.rSx = 172; p.lSx = 172; p.rSz = 8; p.lSz = 8; p.rE = 6 + 10 * w; p.lE = 6 + 10 * w; p.rHx = 14; p.lHx = -10; p.rK = 30 + 20 * w; p.lK = 18 + 20 * w;
                p.lean = 4 * w; p.headX = -6; p.dy = -2 + 3 * w;
            } else if (this.bfT < 0.55) {                             // wall-jump / sideways-boost backflip: tuck, lean back, full backward somersault
                const u = this.bfT / 0.55, tuck = Math.sin(Math.min(1, u * 1.15) * Math.PI);
                p.spin = this.bfS * 360 * smooth(u); p.dy = -5 * tuck;
                p.rK = 60 + 55 * tuck; p.lK = 60 + 55 * tuck; p.rHx = 30 + 60 * tuck; p.lHx = 30 + 60 * tuck; p.rSx = 70 + 40 * tuck; p.lSx = 70 + 40 * tuck; p.rE = 60 + 60 * tuck; p.lE = 60 + 60 * tuck; p.aura = 0.5 * (1 - u);
            } else if (this.flipT < 0.5) {
                const u = this.flipT / 0.5;
                p.spin = 360 * smooth(u);
                p.rK = 95; p.lK = 95; p.rHx = 85; p.lHx = 85; p.rSx = 95; p.lSx = 95; p.rE = 120; p.lE = 120;
            }
            if (speedX > 1.5) p.lean += 6;
            return p;
        }
        if (speedX > 1.4) {
            const rate = 15 + 7 * Math.min(1, speedX / 8.5);
            this.runPhase += dt * rate;
            const ph = this.runPhase;
            const sR = Math.sin(ph), sL = Math.sin(ph + Math.PI);
            p.lean = 19; p.dy = -Math.abs(Math.cos(ph)) * 3.4 - 1.5;
            p.rHx = sR * 70; p.lHx = sL * 70; p.rK = 14 + Math.max(0, Math.cos(ph)) * 96; p.lK = 14 + Math.max(0, Math.cos(ph + Math.PI)) * 96;
            p.rSx = -sR * 66 + 6; p.lSx = -sL * 66 + 6; p.rE = 82 + sR * 18; p.lE = 82 + sL * 18; p.rSz = 8; p.lSz = 8;
            p.torsoY = sR * 13; p.headX = -9;
            return p;
        }
        // idle
        const b = Math.sin(t * 2.3);
        p.dy = b * 0.5 - 0.5; p.lean = 2 + b * 1.2; p.rSx = 14 + b * 3; p.lSx = 14 - b * 3; p.rE = 36; p.lE = 36; p.rSz = 14; p.lSz = 14;
        p.rHx = 5; p.lHx = -3; p.rK = 10 + b * 2; p.lK = 8; p.headX = -2;
        return p;
    }

    #velPitch() {
        const f = this.f;
        const vx = Math.abs(f.vx), vy = -f.vy;
        return Math.atan2(vy, Math.max(vx, 0.001)) / D2R;
    }

    // ---------------------------------------------------------------- attack overlays
    /** Returns { w, kind, u, pose } for an in-progress attack, or null. */
    #attackOverlay(alpha) {
        const f = this.f;
        const rip = f.char === 'bulwark' && (f.riposteT > 0 || f.stabT > 0 || f.riposteAfter > 0);      // the riposte reuses the uppercut pose: ready -> thrust -> recover
        if (!rip && (f.attackTimer <= 0 || !f.attackKind)) return null;
        if (f.isRolling || f.hitstun > 0 || f.dizzyTimer > 0 || f.clashStunTimer > 0 || f.isHanging || f.grabbedBy) return null;
        const u = rip ? (f.riposteT > 0 ? 0.13 : f.stabT > 0 ? (() => { const q = 1 - f.stabT / 60; return q < 0.25 ? 0.16 + 0.3 * smooth(q / 0.25) : q < 0.72 ? 0.46 + 0.02 * (q - 0.25) / 0.47 : 0.48 - 0.16 * smooth((q - 0.72) / 0.28); })() : 0.62 + 0.38 * (1 - f.riposteAfter / 42))
                      : clamp01(((f.atkN || ATTACK_FRAMES) - 1 - f.attackTimer + ((f.attackHeld && f.swing && f.swing.chargeable && (f.atkN - f.attackTimer >= f.swing.a - 1)) ? 0 : alpha)) / (f.atkN || ATTACK_FRAMES));
        const w = smooth(u / 0.1) * (1 - smooth(seg(u, 0.72, 1)));
        const k = rip ? 'UP' : f.attackKind;
        const o = {};
        const hand = (f.attackSerial % 2 === 0) ? 'R' : 'L';
        const chg = f.attackHeld ? clamp01(f.meleeCharge / 102) : 0;
        const hv = f.char === 'bulwark', ez = smooth;
        if (f.zv && !rip) { const r = this.#zephMelee(f, u); if (f.char === 'tide') return this.#tideMelee(f, u); if (hv && f.zv === 'K') { r.bw = true; r.bk = true; r.fr = u * 26; r.spinYaw = 0; } return r; }       // Bulwark's backwards attack is a keyframed sword thrust (BW_KEYS.BACK)
        if (hv && !rip && f.atkN === BW_MELEE && ['UP', 'DOWN', 'SIDE_LEFT', 'SIDE_RIGHT'].includes(f.attackKind)) return { w: 1, kind: f.attackKind, u, o: {}, bw: true, fr: u * 60 };       // Bulwark's great-sword melees are keyframed in #bwPose

        if (k === 'JAB') {                                   // around-the-world sword spin
            const wind = smooth(seg(u, 0, 0.2));
            const spin = ez(seg(u, 0.2, 0.86));
            const rec = smooth(seg(u, 0.86, 1));
            o.rSx = lerp(130, 92, wind); o.rSx = lerp(o.rSx, 20, rec); o.rE = 4; o.rSz = 4 + 10 * (1 - wind);
            o.lSx = lerp(20, 60, wind); o.lE = 40; o.lSz = 30;
            o.lean = 8 * wind * (1 - rec); o.dy = -3 * wind * (1 - rec); o.headX = -4; o.rK = 22; o.lK = 18; o.rHx = 12; o.lHx = -8;
            o.blade = smooth(seg(u, 0.02, 0.14)) * (1 - smooth(seg(u, 0.88, 1)));
            o.aura = 0.6 * wind * (1 - rec);
            return { w, kind: k, u, o, spin, spinYaw: spin * Math.PI * 2 };
        }
        if (k === 'UP') {
            const crouch = smooth(seg(u, 0, 0.16)) * (1 - smooth(seg(u, 0.16, 0.3)));
            const sw = ez(seg(u, 0.14, 0.46));
            const rec = smooth(seg(u, 0.62, 1));
            const rise = sw * (1 - rec);
            o.rSx = lerp(lerp(8, -38, smooth(seg(u, 0, 0.14))), 178, sw); o.rSx = lerp(o.rSx, 20, rec);
            o.rE = lerp(34, 4, sw); o.rSz = 12;
            o.lSx = lerp(18, 150, sw); o.lE = 30; o.lSz = 30;
            o.dy = -6 * crouch + 9 * rise; o.lean = lerp(14 * crouch, -12, sw) * (1 - rec);
            o.rK = 70 * crouch + 8; o.lK = 62 * crouch + 8; o.rHx = 34 * crouch - 12 * rise; o.lHx = 18 * crouch - 6 * rise;
            o.torsoY = -24 * crouch + 18 * sw * (1 - rec); o.headX = -20 * sw;
            o.blade = smooth(seg(u, 0.06, 0.2)) * (1 - smooth(seg(u, 0.78, 0.98)));
            if (f.stabT > 0) {                                  // the counter's stab: a hard lunge into the chest, a long hold, then a slow heave to pull the sword out (0.8 s)
                const q = 1 - f.stabT / 60, th = smooth(seg(q, 0, 0.25)), pull = smooth(seg(q, 0.72, 1)), hold = th * (1 - pull);
                o.fwd = 18 * hold; o.lean = 26 * th - 38 * pull; o.dy = -12 * hold + 6 * pull; o.torsoY = 14 * th - 20 * pull; o.headX = -38 * hold + 14 * pull;
                o.rSx = lerp(o.rSx, 130, hold); o.lSx = lerp(o.lSx, 110, hold); o.rK = 40 * hold + 20 * pull; o.lK = 30 * hold; o.aura = 1; o.blade = 1;
                o.shake = Math.sin(q * 90) * 2.5 * hold;
            }
            return { w, kind: k, u, o, sw };
        }
        if (k === 'DOWN') {
            const tuck = smooth(seg(u, 0, 0.2)) * (1 - smooth(seg(u, 0.22, 0.36)));
            const st = smooth(seg(u, 0.2, 0.36)) * (1 - smooth(seg(u, 0.72, 1)));
            o.rHx = 88 * tuck + 22 * st; o.lHx = 80 * tuck + 8 * st; o.rK = 112 * tuck + 3 * st; o.lK = 104 * tuck + 3 * st;
            o.rSx = 168 * tuck + 70 * st; o.lSx = 160 * tuck + 62 * st; o.rSz = 32; o.lSz = 36; o.rE = 20; o.lE = 24;
            o.lean = 8 * st - 4 * tuck; o.dy = -2 * tuck - 3 * st; o.headX = 16 * st; o.fwd = 3 * st;
            return { w, kind: k, u, o, st };
        }
        if (k === 'SIDE_LEFT' || k === 'SIDE_RIGHT') {
            const wind = smooth(seg(u, 0, 0.28));
            const swing = ez(seg(u, 0.28, hv ? 0.56 : 0.5));
            const rec = smooth(seg(u, 0.6, 1));
            let a = lerp(14, 205, wind); a = lerp(a, 8, swing); a = lerp(a, 16, rec);
            o.rSx = a; o.rE = lerp(26, 10, swing); o.rSz = lerp(10, 16, wind) * (1 - swing * 0.5); o.rSy = lerp(0, 0, wind);
            o.lSx = lerp(lerp(14, 28, wind), -36, swing); o.lSz = lerp(14, 50, swing); o.lE = 30;
            o.torsoY = lerp(lerp(0, 34, wind), -28, swing) * (1 - rec); o.twist = lerp(lerp(0, 18, wind), -14, swing) * (1 - rec);
            o.lean = lerp(lerp(0, -12, wind), 22, swing) * (1 - rec); o.fwd = 10 * swing * (1 - rec);
            o.rHx = 40 * swing * (1 - rec) - 8 * wind * (1 - swing); o.lHx = -22 * swing * (1 - rec); o.rK = 26 * swing + 10; o.lK = 18 + 22 * wind * (1 - swing);
            o.dy = -2.5 * swing; o.headX = -6 * wind + 10 * swing;
            o.blade = smooth(seg(u, 0.02, 0.14)) * (1 - smooth(seg(u, 0.78, 0.98)));
            return { w, kind: k, u, o, swing, wind };
        }
        if (k === 'LUNGE') {
            const el = Math.atan2(Math.sin(f.attackFxAngle), Math.max(Math.abs(Math.cos(f.attackFxAngle)), 0.001)) / D2R;
            o.pitch = el; o.rSx = 92; o.rE = 2; o.rSz = 2; o.lSx = -38; o.lSz = 22; o.lE = 18;
            o.rHx = -20; o.lHx = -26; o.rK = 6; o.lK = 12; o.headX = -14; o.lean = 4;
            o.roll = 720 * smooth(seg(u, 0.04, 0.82)); o.blade = smooth(seg(u, 0, 0.1)) * (1 - smooth(seg(u, 0.84, 1))); o.aura = 1;
            return { w: smooth(u / 0.07) * (1 - smooth(seg(u, 0.84, 1))), kind: k, u, o, el };
        }
        return null;
    }

    /** Zephyr's melees: haymaker (H), running thrust (T), backwards drop kick (K), uppercut (UG), bicycle kick (UA), iron sweep (DG), double-leg stomp (DA) */
    #zephMelee(f, u) {
        const ez = smooth, Sg = (a, b) => ez(seg(u, a, b));
        // Luminent 3-hit: full body poses only (do not remap C2→H / C3→SL)
        if (f.char === 'luminent' && f.zv === 'H' && f._pin) {
            // Only after a hit: sword stays in for 0.6 s, then he pulls it back out.
            const o = { rSx: 92, lSx: 30, rSz: 0, lSz: 8, rE: 0, lE: 18, rHx: 0, lHx: 0, rK: 12, lK: 14, lean: 8, dy: 0, fwd: 8, torsoY: 0, twist: 0, headX: 0, pitch: 0, spin: 0, blade: 1 };
            const pull = Sg(0.72, 0.94), rec = Sg(0.9, 1);
            o.rSx = lerp(92, 16, pull);
            o.rE = lerp(0, 36, pull);
            o.rSz = lerp(0, -80, pull) * (1 - rec);
            o.lean = lerp(10, -62, pull) * (1 - rec);
            o.torsoY = 18 * pull * (1 - rec);
            o.headX = -14 * pull * (1 - rec);
            return { w: 1, kind: 'ZM', u, o, spinYaw: 0 };
        }
        const v = f.zv === 'C2' ? 'H' : f.zv === 'C3' ? 'SL' : f.zv, o = {};
        let spinYaw = 0;
        Object.assign(o, { rSx: 20, lSx: 20, rSz: 12, lSz: 12, rE: 20, lE: 20, rHx: 0, lHx: 0, rK: 8, lK: 8, lean: 0, dy: 0, fwd: 0, torsoY: 0, twist: 0, headX: 0, pitch: 0, spin: 0 });
        if (v === 'H') {
            const wind = Sg(0, 0.3), sw = Sg(0.3, 0.55), rec = Sg(0.68, 1);
            o.rSx = lerp(lerp(20, 168, wind), 84, sw); o.rSx = lerp(o.rSx, 20, rec); o.rE = lerp(44, 6, sw); o.rSz = 20;
            o.lSx = lerp(lerp(20, -26, wind), 48, sw); o.lSx = lerp(o.lSx, 20, rec); o.lE = 34;
            o.lean = lerp(lerp(0, -14, wind), 18, sw) * (1 - rec); o.torsoY = lerp(lerp(0, -26, wind), 22, sw) * (1 - rec); o.twist = lerp(lerp(0, -8, wind), 10, sw) * (1 - rec);
            o.fwd = 10 * sw * (1 - rec); o.dy = -2 * wind * (1 - rec); o.rHx = 26 * sw * (1 - rec); o.lHx = -22 * sw * (1 - rec); o.rK = 16; o.lK = 22; o.headX = -6 * sw;
        } else if (v === 'T') {                                          // running leap: a thrusting punch, then a 0.3 s stagger
            const pun = Sg(0, 0.2), stag = Sg(0.5, 0.65) * (1 - Sg(0.82, 1)), rec = Sg(0.82, 1), chg = f.attackHeld && f.swing && f.swing.chargeable && f.atkN - f.attackTimer >= f.swing.a - 1;
            o.rSx = lerp(lerp(20, 96, pun), 36, stag); o.rE = lerp(30, 3, pun); o.rSz = 6; o.lSx = lerp(lerp(20, -34, pun), 70, stag); o.lE = 30;
            o.lean = lerp(24 * pun, 34, stag) * (1 - rec * 0.6); o.fwd = 14 * pun * (1 - stag); o.torsoY = -18 * pun * (1 - stag);
            o.rHx = lerp(42 * pun, 52, stag); o.lHx = lerp(-34 * pun, -26, stag); o.rK = lerp(20, 64, stag); o.lK = lerp(24, 40, stag); o.headX = 12 * stag; o.dy = -5 * stag;
            if (chg) { o.rSx = -20; o.rE = 70; o.lSx = 40; o.lean = 22; o.dy = -9; o.rK = 76; o.lK = 70; o.rHx = 36; o.lHx = -20; o.torsoY = 18; }       // charging: coiled low, about to spring
        } else if (v === 'K') {
            const sg = 1, kz = f.char === 'zephyr' || f.char === 'driller' ? 1 : 0.55, chg = f.attackHeld && f.swing && f.swing.chargeable && f.atkN - f.attackTimer >= f.swing.a - 1;
            const tuck = Sg(0, 0.18), thr = Sg(0.18, 0.34), back = Sg(0.8, 1), lie = f.grounded ? Sg(0.6, 0.7) * (1 - Sg(0.86, 1)) : 0;
            o.pitch = sg * kz * (-82 * tuck - 8 * lie) * (1 - back);
            o.rHx = lerp(lerp(0, 92, tuck), 4, thr); o.rK = lerp(lerp(8, 122, tuck), 3, thr); o.lHx = lerp(0, -22, tuck); o.lK = lerp(8, 46, tuck);
            o.rSx = 56; o.lSx = 70; o.rSz = 44; o.lSz = 44; o.rE = 20; o.lE = 20; o.dy = -22 * lie; o.headX = -10 * tuck;
            o.rHx *= (1 - back); o.rK = lerp(o.rK, 8, back);
            if (chg) { o.pitch = 0; o.rSx = 30; o.lSx = 60; o.dy = -9; o.rK = 80; o.lK = 70; o.rHx = 40; o.lHx = -24; o.lean = -8; o.torsoY = 14; }       // charging: crouched, about to spring
        } else if (v === 'SL') {                                         // down melee for the others: weapon / fists up, then a slam
            const up = Sg(0, 0.3), sl = Sg(0.3, 0.46), rec = Sg(0.7, 1);
            o.rSx = lerp(lerp(20, 172, up), 40, sl); o.lSx = lerp(lerp(20, 172, up), 44, sl); o.rE = lerp(30, 4, sl); o.lE = lerp(30, 6, sl); o.rSz = 10; o.lSz = 10;
            o.lean = lerp(lerp(0, -12, up), 26, sl) * (1 - rec); o.dy = lerp(0, 6, sl) * (1 - rec); o.rK = lerp(8, 34, sl); o.lK = lerp(8, 34, sl); o.torsoY = 0;
        } else if (v === 'UG') {
            const crouch = Sg(0, 0.22) * (1 - Sg(0.22, 0.36)), pun = Sg(0.22, 0.42) * (1 - Sg(0.68, 1));
            o.rSx = lerp(lerp(8, -22, crouch), 176, pun); o.rE = lerp(56, 4, pun); o.rSz = 10; o.lSx = lerp(30, 60, pun); o.lE = 40;
            o.lean = lerp(14 * crouch, -10, pun); o.dy = -6 * crouch + 10 * pun; o.rK = 64 * crouch + 8; o.lK = 56 * crouch + 8; o.rHx = 28 * crouch - 10 * pun; o.lHx = 14 * crouch; o.torsoY = -22 * crouch + 20 * pun; o.headX = -16 * pun;
        } else if (v === 'UA') {
            const sp = Sg(0.12, 0.86), p = u * 40;
            o.spin = 360 * sp; o.rSx = 54; o.lSx = 54; o.rSz = 56; o.lSz = 56; o.rE = 30; o.lE = 30;
            o.rHx = 72 * Math.sin(p); o.lHx = -72 * Math.sin(p); o.rK = 56 - 46 * Math.sin(p); o.lK = 56 + 46 * Math.sin(p); o.dy = -3;
        } else if (v === 'DG') {
            const crouch = Sg(0, 0.2) * (1 - Sg(0.82, 1)), sp = Sg(0.2, 0.74);
            spinYaw = Math.PI * 2 * sp;
            o.dy = -17 * crouch; o.rHx = 90 * crouch; o.rK = lerp(8, 2, crouch); o.lHx = 34 * crouch; o.lK = lerp(8, 118, crouch);
            o.rSx = 40; o.lSx = 40; o.rSz = 64; o.lSz = 64; o.lean = 8 * crouch; o.headX = 6 * crouch;
        } else if (v === 'DA') {
            const tuck = Sg(0, 0.25), thr = Sg(0.25, 0.4), back = Sg(0.82, 1);
            o.rHx = lerp(lerp(0, 104, tuck), 6, thr) * (1 - back); o.lHx = lerp(lerp(0, 96, tuck), 2, thr) * (1 - back); o.rK = lerp(lerp(8, 120, tuck), 2, thr); o.lK = lerp(lerp(8, 126, tuck), 2, thr);
            o.pitch = 20 * thr * (1 - back); o.rSx = 120; o.lSx = 120; o.rSz = 48; o.lSz = 48; o.lean = -6 * thr; o.dy = 4 * thr;
        }
        if (f.char !== 'zephyr') { const y = this.#styleTweak(f, v, u, o, Sg); if (y) spinYaw = y; }
        if (f.char !== 'zephyr' && this.charLook.weapon !== 'fist' && !this.bwSw) o.blade = Sg(0, 0.08) * (1 - Sg(0.9, 1));        // weapon characters keep their weapon out for the whole move
        return { w: 1, kind: 'ZM', u, o, spinYaw };
    }

    /** Zephyr's melees: three wind rings (as wide as the hitbox) that ride the hitbox */
    #zephRings(f) {
        const hb = f.zv && f.attackTimer > 0 ? f.activeHitbox : null;
        if (!this.zRings) {
            if (!hb) return;
            const g = new THREE.TorusGeometry(1, 0.06, 10, 56); this.zRings = []; this.zHist = [];
            for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); m.visible = false; m.renderOrder = 8; this.root.add(m); this.zRings.push(m); }
        }
        if (hb) { this.zHist.unshift({ x: hb.x - f.x, y: -(hb.y - f.y) }); if (this.zHist.length > 10) this.zHist.pop(); } else if (this.zHist.length) this.zHist.pop();
        const H = this.zHist, d = this._zd || (this._zd = new THREE.Vector3());
        for (let i = 0; i < 3; i++) {
            const m = this.zRings[i], h = H[Math.min(H.length - 1, i * 2)];
            if (!hb || !h) { m.visible = false; continue; }
            const h1 = H[Math.min(H.length - 1, i * 2 + 1)] || h;
            d.set(h.x - h1.x, h.y - h1.y, 0); if (d.lengthSq() < 0.01) d.set(f.facing, 0.2, 0);
            m.visible = true; m.position.set(h.x, h.y, 0); m.quaternion.setFromUnitVectors(this._zz || (this._zz = new THREE.Vector3(0, 0, 1)), d.normalize());
            const r = (f.char === 'zephyr' ? Math.max(hb.w, hb.h) * 2 : Math.max(hb.w, hb.h)) / 2; m.scale.set(r * (1 - 0.1 * i), r * (1 - 0.1 * i), r * 0.5); m.material.opacity = 0.75 - 0.2 * i;
        }
    }

    /** Umbra's props: a rainbow whip for the side attacks, three big playing cards for the backwards and down ones, his top hat flying off for the up one,
     *  and the projectile he has soaked up floating over his head. */
    #umbraCards(f) {
        const hb = f.zv && f.attackTimer > 0 ? f.activeHitbox : null;
        if (!this.uP) {
            const cg = new THREE.BoxGeometry(21, 31.5, 1.2), cards = [];                                  // three cards, 3x the size they used to be
            for (let i = 0; i < 3; i++) {
                const m = new THREE.Mesh(cg, new THREE.MeshBasicMaterial({ color: i === 1 ? 0xfecaca : 0xf8fafc })); m.visible = false; m.renderOrder = 8; this.root.add(m); cards.push(m);
            }
            const hat = new THREE.Group(), dk = new THREE.MeshBasicMaterial({ color: 0x111827 });
            const br = new THREE.Mesh(new THREE.CylinderGeometry(12.4, 12.4, 1.4, 20), dk), cr = new THREE.Mesh(new THREE.CylinderGeometry(7.4, 8.2, 12, 18), dk); cr.position.y = 6.5;
            const bd = new THREE.Mesh(new THREE.CylinderGeometry(8.4, 8.4, 2.4, 18), new THREE.MeshBasicMaterial({ color: 0xa78bfa })); bd.position.y = 2.2;
            hat.add(br, cr, bd); hat.visible = false; hat.renderOrder = 8; this.root.add(hat);
            const whip = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffffff }), 24);
            whip.frustumCulled = false; whip.visible = false; whip.renderOrder = 8; whip.setColorAt(0, new THREE.Color(1, 1, 1)); this.root.add(whip);
            this.uP = { cards, hat, whip, dm: new THREE.Object3D(), col: new THREE.Color() };
        }
        const P = this.uP, volt = f.char === 'volt', side = f.zv === 'H' || f.zv === 'T', hatMove = f.zv === 'UG' && !volt, on = f.zv && f.attackTimer > 0;
        const u = on ? clamp01(((f.atkN || 20) - 1 - f.attackTimer) / (f.atkN || 20)) : 0;
        if (this.hatParts) for (const m of this.hatParts) m.visible = !(hatMove && on && u > 0.08 && u < 0.92);            // the real hat comes off for the throw
        // ---- the rainbow whip: starts at the hand, cracks out along the swing, each bead a colour of the rainbow
        if (side && on && u > 0.14 && u < 0.88) {
            const ext = Math.min(1, (u - 0.14) / 0.14) * Math.min(1, (0.88 - u) / 0.12), R = (volt ? (f.zv === 'T' ? 150 : 135) : f.char === 'umbra' && f.zv === 'T' ? 120 : 150) * ext, d = f.facing || 1;
            const th = 0.75 - 1.35 * Math.min(1, Math.max(0, (u - 0.14) / 0.6)), hx = d * 14, hy = 6, N = P.whip.count;
            for (let i = 0; i < N; i++) {
                const t = i / (N - 1), wave = Math.sin(t * 9 - this.t * 38) * 9 * t * (1 - 0.4 * t) * ext;
                const x = hx + Math.cos(th) * R * t * d + -Math.sin(th) * wave * d, y = hy + Math.sin(th) * R * t + Math.cos(th) * wave;
                P.dm.position.set(x, y, 3); const r = (3.2 + 2.2 * (1 - t)) * (volt ? 1.35 : 1); P.dm.scale.set(r, r, r); P.dm.updateMatrix(); P.whip.setMatrixAt(i, P.dm.matrix);
                if (volt) P.whip.setColorAt(i, P.col.setHSL(0.13 + 0.03 * Math.sin(t * 12 - this.t * 50), 1, 0.52 + 0.2 * (1 - t) + 0.12 * Math.sin(i * 2.1 + this.t * 60)));       // yellow, with sparks flickering along it
                else P.whip.setColorAt(i, P.col.setHSL(((t * 0.9 + this.t * 1.4) % 1), 1, 0.58));
            }
            P.whip.instanceMatrix.needsUpdate = true; if (P.whip.instanceColor) P.whip.instanceColor.needsUpdate = true; P.whip.visible = true;
        } else P.whip.visible = false;
        // ---- thrown hat (up) and cards (backwards / down)
        const cx = hb ? hb.x - f.x : 0, cy = hb ? -(hb.y - f.y) : 0, r = hb ? Math.max(hb.w, hb.h) * 0.5 : 0;
        P.hat.visible = !!hb && hatMove;
        if (P.hat.visible) { P.hat.position.set(cx, cy - 6, 0); P.hat.rotation.set(0.3, this.t * 18, this.t * 9); P.hat.scale.setScalar(1.5); }
        for (let i = 0; i < 3; i++) {
            const m = P.cards[i], a = this.t * 20 + i * Math.PI * 2 / 3;
            m.visible = !volt && !!hb && !side && !hatMove;
            if (m.visible) { m.position.set(cx + Math.cos(a) * r * 0.55, cy + Math.sin(a) * r * 0.45, 2); m.rotation.set(0, a, a * 1.3); }
        }
    }

    /** Umbra's stored projectile: a plain purple ball above his name plate (fixed there, it never follows his animation) */
    #umbraStore(f) {
        if (!this.uBall) {
            const g = new THREE.Mesh(new THREE.SphereGeometry(11, 16, 12), new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.95, depthTest: false, toneMapped: false }));
            g.visible = false; g.renderOrder = 22; g.position.set(0, 112, 0); this.root.add(g); this.uBall = g;
        }
        this.uBall.visible = !!(f.storedC && f.storedC !== '') && this.root.visible;
        if (!this.uVuln) {                                                   // open-guard window after a missed hat throw: a purple flicker over his body
            const v = new THREE.Mesh(new THREE.SphereGeometry(52, 16, 12), new THREE.MeshBasicMaterial({ color: 0xc026d3, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false }));
            v.visible = false; v.renderOrder = 21; v.position.set(0, 4, 0); this.root.add(v); this.uVuln = v;
        }
        this.uVuln.visible = f.vulnT > 0 && this.root.visible && Math.floor(f.vulnT / 3) % 2 === 0;
        // burn timer over a burning fighter (Ember's fireball): seconds left
        if (!this.bTimer) {
            const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48; const tx = new THREE.CanvasTexture(cv);
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false, toneMapped: false }));
            sp.scale.set(64, 24, 1); sp.position.set(0, 100, 0); sp.renderOrder = 23; sp.visible = false; this.root.add(sp); this.bTimer = { sp, cv, tx, n: -1 };
        }
        { const bt = this.bTimer, sec = f.burnT > 0 ? Math.ceil(f.burnT / 6) / 10 : 0; bt.sp.visible = sec > 0 && this.root.visible;
          if (sec > 0 && bt.n !== sec) { bt.n = sec; const c2 = bt.cv.getContext('2d'); c2.clearRect(0, 0, 128, 48); c2.font = 'bold 30px sans-serif'; c2.textAlign = 'center'; c2.fillStyle = '#fb923c'; c2.strokeStyle = '#431407'; c2.lineWidth = 5; const t = '🔥' + (sec).toFixed(1) + 's'; c2.strokeText(t, 64, 34); c2.fillText(t, 64, 34); bt.tx.needsUpdate = true; } }
        // backstab chain counter (only the cloaked Umbra sees it): x1.25, x1.56, x1.95 ...
        if (!this.uChain) {
            const cv = document.createElement('canvas'); cv.width = 128; cv.height = 48;
            const tx = new THREE.CanvasTexture(cv);
            const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false, toneMapped: false }));
            sp.scale.set(64, 24, 1); sp.position.set(0, 138, 0); sp.renderOrder = 23; sp.visible = false; this.root.add(sp);
            this.uChain = { sp, cv, tx, n: -1 };
        }
        const ch = this.uChain, showCh = f.cloakT > 0 && f === viewerFighter();
        ch.sp.visible = showCh;
        if (showCh && ch.n !== f.bsN) {
            ch.n = f.bsN; const c2 = ch.cv.getContext('2d'); c2.clearRect(0, 0, 128, 48);
            c2.font = 'bold 34px sans-serif'; c2.textAlign = 'center'; c2.fillStyle = '#fde047'; c2.strokeStyle = '#3b0764'; c2.lineWidth = 5;
            const t = 'x' + Math.pow(1.25, (f.bsN || 0) + 1).toFixed(2); c2.strokeText(t, 64, 36); c2.fillText(t, 64, 36); ch.tx.needsUpdate = true;
        }
    }

    /** gives each character's melee its own body language on top of the shared pose (returns a yaw spin, or 0) */
    #styleTweak(f, v, u, o, Sg) {
        const sw = (a, b) => Sg(a, b), P2 = Math.PI * 2;
        switch (f.char) {
            case 'luminent': {                                               // side: 1.2 s thrust → sword stays in → lean back + forward kick
                const zv = f.zv;
                if (zv === 'H') {
                    // timeline (u 0..1 over 1.2 s): coil → thrust in → hold blade in foe → lean back + kick → recover
                    const coil = sw(0, 0.12), thrust = sw(0.08, 0.22), hold = sw(0.2, 0.55), kick = sw(0.52, 0.78), rec = sw(0.85, 1);
                    // Sword stays driven forward the whole time after the thrust (never yanks out)
                    const bladeIn = Math.max(thrust, hold, kick * 0.85) * (1 - rec * 0.7);
                    o.rSx = lerp(lerp(30, -20, coil), 175, thrust) * (1 - rec * 0.35) + 28 * rec;
                    o.rSx = Math.max(o.rSx, 150 * bladeIn * (1 - rec * 0.5) + 30 * rec);
                    o.lSx = lerp(lerp(20, 45, coil), 65, thrust);
                    o.rE = lerp(50, 2, thrust); o.lE = 16;
                    o.rSz = 6; o.lSz = 12;
                    // Lean FORWARD on thrust, then LEAN BACK for the kick while sword stays in
                    o.lean = lerp(lerp(-10 * coil, 32 * thrust, thrust > 0 ? 1 : 0), -38 * kick, kick > 0 ? 1 : 0) * (1 - rec);
                    o.fwd = lerp(lerp(-8 * coil, 36 * thrust, thrust > 0 ? 1 : 0), 28 * kick, kick > 0 ? 1 : 0) * (1 - rec * 0.5);
                    o.torsoY = lerp(lerp(12 * coil, -10 * thrust, thrust > 0 ? 1 : 0), 18 * kick, kick > 0 ? 1 : 0) * (1 - rec);
                    o.twist = 6 * bladeIn - 10 * kick * (1 - rec);
                    o.dy = -4 * coil * (1 - thrust) + 6 * kick * (1 - rec);
                    // Kick leg punches forward while standing foot plants
                    o.rHx = lerp(20 * hold, 110 * kick, kick > 0 ? 1 : 0) * (1 - rec);
                    o.rK = lerp(18, 6, kick); o.lHx = lerp(-16, -50, kick) * (1 - rec); o.lK = 22 + 30 * kick * (1 - rec);
                    o.headX = 8 * bladeIn + 12 * kick * (1 - rec);
                }
                else if (zv === 'T') { const e = sw(0, 0.16) * (1 - 0.6 * sw(0.55, 1)); o.dy = -15 * e; o.lean = -26 * e; o.torsoX = -8 * e; o.rHx = 84 * e; o.lHx = 74 * e; o.rHz = 3 + 5 * e; o.lHz = 3 + 7 * e; o.rK = 14 * e; o.lK = 24 * e; o.rSx = 8 - 30 * e; o.lSx = 8 - 40 * e; o.rSz = 10 + 40 * e; o.lSz = 10 + 46 * e; o.rE = 18 + 10 * e; o.lE = 18 + 10 * e; o.headX = -6 * e; }      // the same skid as Ember's Side-F slide (animation only)
                else if (zv === 'K') { o.rSx = 100; o.lSx = 100; o.rE = 20; o.lE = 20; return Math.PI * Math.sin(Math.PI * sw(0.1, 0.78)); }
                else if (zv === 'UG' || zv === 'UA') { const up = sw(0.12, 0.34) * (1 - sw(0.75, 1)); o.rSx = lerp(-16, 176, sw(0.12, 0.34)) * (1 - sw(0.8, 1)) + 20 * sw(0.8, 1); o.lSx = o.rSx; o.lean = -10 * up; o.dy = 8 * up; o.rHx = 20 * up; o.lHx = -14 * up; o.rK = 20 + 50 * up; o.lK = 20; }
                else if (zv === 'DG') { o.rSx = 92; o.lSx = 92; o.rSz = 30; o.lSz = 30; o.rE = 6; o.lE = 6; o.dy = 6 * sw(0, 0.15) * (1 - sw(0.8, 1)); return P2 * sw(0.14, 0.52); }
                break; }
            case 'umbra':                                                    // low and twisting, one blade then the other
                o.dy = Math.min(o.dy, -7 * Math.sin(Math.PI * Math.min(1, u * 1.2)));
                if (v === 'H') { const a2 = sw(0.45, 0.62); o.lSx = lerp(40, 160, a2) * (1 - sw(0.7, 1)) + 20 * sw(0.7, 1); o.lE = 10; o.twist = (o.twist || 0) - 26 * a2 * (1 - sw(0.7, 1)); }
                else if (v === 'T') { o.pitch = -52 * sw(0, 0.18) * (1 - sw(0.8, 1)); o.rSx = 120; o.lSx = 20; o.rHx = 20; o.lHx = -40; o.rK = 40; o.lK = 70; }
                else if (v === 'K') { o.spin = -360 * sw(0.1, 0.7); o.rSx = 140; o.lSx = 140; o.rK = 90; o.lK = 90; }
                else if (v === 'UG') { o.dy = -16 * sw(0, 0.2) * (1 - sw(0.3, 0.5)); o.lean = 22 * sw(0, 0.25) * (1 - sw(0.5, 0.8)); o.lSx = 110; o.lE = 40; }
                else if (v === 'SL') { o.dy = -20 * sw(0.1, 0.34) * (1 - sw(0.8, 1)); o.rSx = lerp(60, 20, sw(0.3, 0.46)); o.lSx = 50; o.twist = -30 * sw(0.1, 0.3); o.lean = 12; }
                break;
            case 'volt':                                                     // fast, small, alternating punches
                if (v === 'H') { const a1 = Math.sin(Math.PI * Math.min(1, sw(0.1, 0.3) * (1 - sw(0.3, 0.38)) * 1)), a2 = Math.sin(Math.PI * Math.min(1, sw(0.38, 0.5) * (1 - sw(0.5, 0.58)))), a3 = sw(0.62, 0.72) * (1 - sw(0.85, 1)); o.rSx = 20 + 76 * a1 + 76 * a3; o.lSx = 20 + 76 * a2; o.rE = 14; o.lE = 14; o.lean = 8 + 8 * (a1 + a2 + a3); o.fwd = 4 * (a1 + a2) + 8 * a3; o.torsoY = 14 * a1 - 14 * a2; }
                else if (v === 'T') { o.lean = 40; o.rSx = -30; o.lSx = -30; o.rE = 40; o.lE = 40; o.rHx = 40; o.lHx = -40; }
                else if (v === 'K') { o.pitch *= 0.8; o.rSx = 100; o.lSx = 20; }
                else if (v === 'UG') { o.rSx = lerp(0, 178, sw(0.15, 0.3)) * (1 - sw(0.6, 0.9)) + 20 * sw(0.6, 0.9); o.lSx = 24; }
                else if (v === 'SL') { const kn = sw(0, 0.3) * (1 - sw(0.3, 0.4)); o.rHx = 110 * kn; o.rK = 120 * kn + 8; o.dy = -4 * kn + 6 * sw(0.3, 0.45) * (1 - sw(0.7, 1)); o.rSx = 120; o.lSx = 120; o.rSz = 40; o.lSz = 40; }
                break;
            case 'ember':                                                    // big hot swings, a lot of body
                if (v === 'H') { o.twist *= 1.5; o.rSz = 50; return P2 * 0.5 * sw(0.28, 0.6); }
                else if (v === 'T') { o.pitch = -20 * sw(0, 0.2); o.dy = -14 * sw(0, 0.2); o.rHx = 92 * sw(0, 0.2); o.lK = 110 * sw(0, 0.2); o.lHx = 30 * sw(0, 0.2); o.rSx = 50; o.lSx = 50; o.rSz = 56; o.lSz = 56; }
                else if (v === 'K') { o.pitch = -45 * sw(0, 0.2) * (1 - sw(0.8, 1)); o.rHx = 84; o.rK = 3; o.lHx = -30; o.lK = 40; o.rSx = 20; o.lSx = 20; o.rSz = 10; o.lSz = 10; return P2 * sw(0.15, 0.7); }
                else if (v === 'UG') { o.dy = lerp(o.dy, 12, sw(0.2, 0.4)); o.rHx = 14; o.lHx = -16; o.rK = 66; o.lK = 20; o.rSx = 178; o.lSx = 60; }
                else if (v === 'SL') { const kn = sw(0, 0.28) * (1 - sw(0.28, 0.42)); o.rHx = 100 * kn; o.rK = 100 * kn + 8; o.rSx = 120 * kn; o.lSx = 120 * kn; o.dy += 8 * sw(0.28, 0.45) * (1 - sw(0.7, 1)); }
                break;
            case 'tide':                                                     // staff: spins and sweeps, flowing
                if (v === 'H') { o.rSx = 90; o.lSx = 90; o.rSz = 20; o.lSz = 20; o.rE = 10; o.lE = 10; return P2 * sw(0.2, 0.62); }
                else if (v === 'T') { o.dy = -10 * sw(0, 0.2); o.rK = 70; o.lK = 20; o.rHx = 40; o.lHx = -30; o.rSz = 80; o.lSz = 80; o.rSx = 70; o.lSx = 70; o.lean = 30; }
                else if (v === 'K') { o.lean = -20 * sw(0, 0.2); o.rSz = 70; o.lSz = 70; o.rSx = 80; o.lSx = 80; o.pitch *= 0.5; }
                else if (v === 'UG') { o.rSx = 172; o.lSx = 172; o.rSz = 20; o.lSz = 20; o.dy = 8 * sw(0.2, 0.4) * (1 - sw(0.6, 0.9)); o.lean = -6; }
                else if (v === 'SL') { o.rSx = lerp(176, 60, sw(0.3, 0.46)); o.lSx = lerp(176, 30, sw(0.3, 0.46)); o.rSz = 14; o.lSz = 14; o.lean = 20 * sw(0.3, 0.46) * (1 - sw(0.7, 1)); }
                break;
            case 'terra': {                                                  // slow, heavy, planted; rocks in hand
                o.dy -= 5 * Math.sin(Math.PI * Math.min(1, u * 1.1));
                if (v === 'H') { o.rSx = lerp(-40, 96, sw(0.25, 0.5)); o.lSx = 30; o.rE = 20; o.lean = lerp(-10, 26, sw(0.25, 0.5)); o.twist *= 1.5; }
                else if (v === 'T') { const dv = sw(0.05, 0.32) * (1 - sw(0.7, 1)); o.pitch = 82 * dv; o.dy = -22 * dv; o.fwd = 50 * sw(0.02, 0.3) * (1 - sw(0.7, 1)); o.rSx = 150 * dv + 20; o.lSx = 150 * dv + 20; o.rE = 6; o.lE = 6; o.rK = 10; o.lK = 10; o.rHx = -30 * dv; o.lHx = -30 * dv; }      // a belly-flop slam (animation only)
                else if (v === 'K') { o.rSx = 100; o.lSx = 60; o.rSz = 34; o.lSz = 20; o.rE = 14; o.lE = 40; o.pitch = 0; o.rHx = 0; return P2 * sw(0.14, 0.6); }
                else if (v === 'UG') { const cr = sw(0, 0.3); o.dy -= 12 * cr * (1 - sw(0.3, 0.45)); o.rSx = lerp(-10, 176, sw(0.3, 0.5)); o.lSx = o.rSx; o.rK = 70 * cr; o.lK = 70 * cr; o.lean = lerp(24, -8, sw(0.3, 0.5)); }
                else if (v === 'DG') { const lift = sw(0, 0.3) * (1 - sw(0.3, 0.42)), hit = sw(0.3, 0.45) * (1 - sw(0.7, 1)); o.rK = 8 + 112 * lift; o.rHx = 52 * lift; o.lHx = -12 * lift; o.dy = -6 * lift + 8 * hit; o.rSx = 30; o.lSx = 30; o.rSz = 30; o.lSz = 30; o.lean = -8 * lift + 14 * hit; }
                else if (v === 'DA') {                                         // faces the screen, lifts a rock overhead, flips and slams it down
                    const tn = sw(0, 0.16) * (1 - sw(0.86, 1)), up = sw(0.1, 0.24) * (1 - sw(0.46, 0.56)), fl = sw(0.42, 0.74), sl = sw(0.56, 0.7) * (1 - sw(0.86, 1));
                    o.rSx = lerp(lerp(20, 172, up), 30, sl); o.lSx = o.rSx; o.rE = lerp(30, 4, up); o.lE = o.rE; o.rSz = 12; o.lSz = 12; o.pitch = 360 * fl; o.rK = 40 * up; o.lK = 40 * up; o.dy = -4 * up + 6 * sl;
                    return -Math.PI / 2 * tn;
                }
                break; }
            case 'bulwark':                                                  // shield first
                if (v === 'T') { o.lSx = 92; o.lE = 100; o.lSz = 6; o.rSx = -10; o.rE = 20; o.lean = 30; }
                else if (v === 'K') { o.lSx = 150; o.lE = 60; o.lSz = 10; o.rSx = 40; o.lean = -10; }
                break;
        }
        return 0;
    }

    // ============================================================ per-frame update
    /** level of detail: with many fighters or on a slow device the tiny parts (radius < 4.5) move to a layer the camera does not draw, which cuts ~45 draw calls per fighter */
    #lod(lo) {
        if (!this._small || this._smallRoot !== this.root) {
            this._small = []; this._smallRoot = this.root; this._lodOn = false;
            const sc = new THREE.Vector3();
            this.root.updateMatrixWorld(true);
            this.root.traverse((o) => {
                if (!o.isMesh || o.userData.keepLod) return;
                if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
                o.getWorldScale(sc);
                if (o.geometry.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z) < 4.5) this._small.push(o);
            });
        }
        if (lo === this._lodOn) return;
        this._lodOn = lo;
        for (const o of this._small) o.layers.set(lo ? 1 : 0);
    }

    update(dt, alpha, nowSec) {
        const f = this.f;
        this.#lod(!!S.detailLo);
        this.t += dt;
        this.flipT += dt;

        // ---- placement (interpolated between the last two simulation steps)
        let x = f.x, y = f.y;
        if (!f._teleported) {
            const a = f._slowK < 1 ? Math.min(1, ((f._since || 0) + alpha) * f._slowK) : alpha;   // clock bubble: glide through the slow steps
            x = lerp(f.px, f.x, a); y = lerp(f.py, f.y, a);
        }
        const pos = this.v3.set(wx(x), wy(y), 0);
        const jumped = pos.distanceTo(this.prevPos) > 260;
        if (jumped) this.onTeleport(pos);
        this.prevPos.copy(pos);
        this.root.position.copy(pos);

        // loser of a finished match is gone (blown out of the arena)
        const cloaked = f.cloakT > 0, mineCloak = cloaked && f === viewerFighter();        // a cloaked Umbra: nobody but he can see himself (glowing yellow)
        this.mineCloak = mineCloak;
        const hidden = (S.gameState === 'gameover' && !S.replay && f.stocks <= 0) || f.active === false || f.out === true || (cloaked && !mineCloak) || f.buryT > 0 || f.entryHid === true;
        this.root.visible = !hidden;
        if (hidden) { this.#hideExtras(); return; }

        // ---- Bulwark's Up-F: a floating sword under his feet carries him up
        if (f.swordRide) {
            if (!this.rideSword) { const g = buildSword(false); g.scale.setScalar(1.5); g.rotation.z = Math.PI; const h = new THREE.Group(); h.add(g); this.root.add(h); this.rideSword = h; }
            this.rideSword.visible = true; this.rideSword.position.set(0, -f.height / 2 + 103 + Math.sin(this.t * 14) * 1.5, -14);        // the same sword as the falling ones, tip up, behind him; he stands on its crossguard
        } else if (this.rideSword) this.rideSword.visible = false;

        // ---- pose
        const airNow = !f.grounded && !f.isHanging;
        this.tugT += dt;
        this.hopT += dt;
        this.bfT += dt;
        if (f._bflip && f._bflip !== this.lastBf) { this.bfT = 0; this.flipT = 99; this.bfS = (f._bflipD === f.facing) ? -1 : 1; }
        this.lastBf = f._bflip || 0;
        if (this._lastHold > 0 && !(f._gpHold > 0) && !f._gp && airNow && !(f._gpHold < 0)) { this.flipT = 0; this.bfT = 99; }       // let go of Jump before the hold finished: a natural flip
        this._lastHold = f._gpHold || 0;
        if (f.jumpsLeft < this.lastJumps && f.attackTimer > 0) this.hopT = 0;       // jumping in the middle of a move: no somersault, the knees just tuck for the hop
        else if (airNow && this.wasAir && f.jumpsLeft < this.lastJumps) {   // mid-air jump -> somersault (balloon jumps tug the string instead)
            if (f.balloon && f.maxJumps - f.jumpsLeft > charOf(f.char).jumps) this.tugT = 0; else this.flipT = 0;
        }
        this.wasAir = airNow;
        this.lastJumps = f.jumpsLeft;
        const base = this.#statePose(dt, alpha);
        if (base.tumbleRate) this.tumble += dt * base.tumbleRate * (f.vx >= 0 ? -1 : 1);
        else this.tumble *= Math.exp(-dt * 10);
        const lumSide = f.char === 'luminent' && f._pin && f.attackTimer > 0;
        const smoothK = lumSide ? 1 : (1 - Math.exp(-dt * 26));
        for (const k of POSE_KEYS) this.cur[k] += (base[k] - this.cur[k]) * smoothK;
        // smoothing must not blur cyclic spin/pitch/roll: take those straight from the state pose
        this.cur.spin = base.spin; this.cur.pitch = base.pitch;

        const pose = { ...this.cur };
        if (f.bombPrimed) { pose.aura = Math.max(pose.aura, 0.6 + 0.2 * Math.sin(this.t * 14)); pose.rSx = Math.max(pose.rSx, 70); pose.rE = Math.min(pose.rE, 70); }   // Ember's cluster bomb is primed: he glows
        pose.hide = base.hide;                               // Ember fireball: hide body inside the ball
        this.spinYaw = 0;
        const atk = this.#attackOverlay(alpha);
        if (atk && !atk.bw) this.#charAnim(atk);
        if (atk) {
            if (atk.spinYaw) this.spinYaw = atk.spinYaw * this.visFacing;
            for (const k in atk.o) pose[k] = lerp(pose[k], atk.o[k], atk.w);
            if (f.attackHeld && f.meleeCharge > 0) {                  // charging: tremble + glow
                const c = clamp01(f.meleeCharge / 102);
                pose.twist += Math.sin(this.t * 55) * 2.4 * c; pose.dy += Math.sin(this.t * 70) * 0.8 * c; pose.aura = Math.max(pose.aura, 0.35 + 0.65 * c);
            }
            if (atk.kind === 'LUNGE') { this.visFacing = f.facing; }
            else if (atk.kind === 'ZM') this.visFacing = f.facing;
            else if (atk.kind === 'SIDE_LEFT') this.visFacing = -1;
            else if (atk.kind === 'SIDE_RIGHT') this.visFacing = 1;
            if (atk.bw) this.#bwAttackFx(atk, dt); else this.#attackFx(atk, dt);
        } else {
            this.lastAtkU = 0; this.firedAtk = {};
        }

        if (this.bwSw) this.#bwPose(atk, pose, dt);
        if (f.char === 'driller' && atk && f.zv === 'DG' && f.grounded) {      // Drill into the floor: crouched, the arm straight down so the drill is planted in the ground and spins hard
            const k = Math.min(1, (f.atkN ? (f.atkN - f.attackTimer) / 6 : 1));
            pose.dy = -12 * k; pose.lean = 24 * k; pose.rSx = 6; pose.rSz = 4; pose.rE = 0; pose.lSx = 60; pose.lSz = 30; pose.lE = 80; pose.rK = 46 * k; pose.lK = 40 * k; pose.rHx = 24 * k; pose.lHx = -12 * k; pose.headX = 10 * k;
            pose.torsoY = Math.sin(performance.now() / 25) * 3; pose.spin = 0; pose.pitch = 0; pose.twist = 0;
        }
        if (f.char === 'driller' && atk && f.zv && f.zv !== 'K' && !(f.zv === 'DG' && f.grounded)) {      // Driller melees: the drill stays in his fist; punches cock back and drive forward, the uppercuts and the hammer use the whole arm
            const zv = f.zv, N = f.atkN || 30, e = N - f.attackTimer, sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
            const stg = (MELEE.driller[zv] || { st: [] }).st;
            const multi = zv === 'H' || zv === 'T', e0 = stg[0].a, e1 = stg[stg.length - 1].b;
            let P = 0; for (const q of stg) { const mid = (q.a + q.b) / 2, hw = (q.b - q.a) / 2 + 3; P = Math.max(P, sm(1 - Math.abs(e - mid) / hw)); }      // 0 cocked ... 1 fully extended, once per hit
            pose.rSz = 2; pose.lSx = 28; pose.lSz = 30; pose.lE = 70; pose.torsoX = 0; pose.torsoY = 0; pose.spin = 0; pose.pitch = 0; pose.twist = 0; pose.rK = 20; pose.lK = 20; pose.aura = 0.5; pose.headX = 0;
            if (multi) { P = sm((e - (e0 - 5)) / 5) * (1 - sm((e - (e1 + 1)) / 6)); }      // one thrust out, held while the drill spins through all the hits, then drawn back
            if (zv === 'H' || zv === 'T') { pose.rSx = 92; pose.rSz = 0; pose.rE = 0; pose.torsoY = -24 * (1 - P) + 14 * P; pose.lean = 2 + 12 * P; pose.fwd = -9 + 19 * P; pose.rHx = 12 * P; pose.lHx = -10 * P; pose.lK = 28; pose.lSx = 20 - 14 * P; }      // a straight thrust from the middle of the body: the drill stays level, the shoulder winds back and drives out (no elbow swing)
            else if (zv === 'K') { pose.rSx = 30; pose.rE = 40; pose.lSx = 20; pose.lean = -8 - 6 * P; pose.rHx = 20 + 80 * P; pose.rK = 70 - 62 * P; pose.lK = 26; pose.dy = -2 * P; }
            else if (zv === 'UG') { const w = sm(e / Math.max(1, stg[0].a)); pose.rSx = -8 + 184 * Math.max(P, sm((e - stg[0].a + 3) / 5)); pose.rE = 40 * (1 - P); pose.lean = 16 - 26 * P; pose.dy = -8 * (1 - w) - 4 * P; pose.rK = 34 - 20 * P; pose.lK = 30 - 20 * P; pose.headX = -10 * P; }
            else if (zv === 'UA') { const u = Math.min(1, e / N), c = Math.sin(Math.PI * Math.min(1, u * 1.4)); pose.rSx = 40 + 136 * sm(u * 4); pose.rE = 30 * (1 - sm(u * 4)); pose.lean = 34 - 74 * sm(u * 2.4) + 20 * sm((u - 0.5) * 2); pose.pitch = 0; pose.torsoX = -14 * c; pose.dy = 4 * (1 - sm(u * 3)); pose.rK = 50 * (1 - c * 0.6); pose.lK = 40 * (1 - c * 0.6); pose.rHx = 24 * c; pose.lHx = -10 * c; pose.headX = -12 * c; }
            else if (zv === 'DA') { const k = sm((e - (stg[0].a - 6)) / 6); pose.rSx = 176 - 172 * k; pose.rE = 0; pose.lean = -8 + 24 * k; pose.torsoX = 6 * k; pose.rK = 40 - 20 * k; pose.lK = 40 - 20 * k; pose.headX = 8 * k; }
            else { pose.rSx = 92; pose.rE = 0; pose.lean = 14; }
        }
        if (atk && this.hopT < 0.4) {                       // a jump inside a move: legs bend like a hop, whatever the move's own pose is
            const b = Math.sin(Math.PI * this.hopT / 0.4);
            pose.rK = Math.max(pose.rK, 16 + 80 * b); pose.lK = Math.max(pose.lK, 16 + 80 * b); pose.rHx = Math.max(pose.rHx, 38 * b); pose.lHx = Math.max(pose.lHx, 22 * b);
        }

        // ---- facing (yaw) with a 3/4 bias toward the camera
        const targetYaw = this.visFacing * (90 - 24) * D2R;
        this.yaw += (targetYaw - this.yaw) * (1 - Math.exp(-dt * 22));
        this.yawG.rotation.y = this.yaw + this.spinYaw;

        const sf = this.visFacing;
        this.flip.rotation.z = sf * pose.pitch * D2R - sf * pose.spin * D2R + (this.tumble || 0);
        this.tilt.rotation.set(pose.lean * D2R, pose.twist * D2R, pose.roll * D2R);
        if (this.root) this.root.visible = !pose.hide;
        else if (this.group) this.group.visible = !pose.hide;
        this.tilt.position.set(0, pose.dy, pose.fwd);

        this.torso.rotation.set(pose.torsoX * D2R, pose.torsoY * D2R, pose.torsoZ * D2R);
        this.head.rotation.set(pose.headX * D2R, pose.headY * D2R, pose.headZ * D2R);
        this.armR.sh.rotation.set(-pose.rSx * D2R, pose.rSy * D2R, pose.rSz * D2R);
        this.armL.sh.rotation.set(-pose.lSx * D2R, pose.lSy * D2R, -pose.lSz * D2R);
        this.armR.el.rotation.set(-pose.rE * D2R, 0, 0);
        this.armL.el.rotation.set(-pose.lE * D2R, 0, 0);
        if (this.bwSw) this.#bwAim(dt);
        if (f.char === 'zephyr') this.#zephRings(f);
        else if (f.char === 'umbra') { this.#umbraCards(f); this.#umbraStore(f); }
        else if (f.char === 'volt') this.#umbraCards(f);                       // Volt borrows the whip: a crackling yellow one
        this.legR.hip.rotation.set(-pose.rHx * D2R, 0, pose.rHz * D2R);
        this.legL.hip.rotation.set(-pose.lHx * D2R, 0, -pose.lHz * D2R);
        this.legR.kn.rotation.set(pose.rK * D2R, 0, 0);
        this.legL.kn.rotation.set(pose.lK * D2R, 0, 0);

        // blade + aura (a held firestick replaces the light blade: same swing, longer reach, flame on the tip)
        const lsb = this.charLook.weapon === 'blade';                                // Luminent's lightsaber is always out
        if (this.tRock) { const z = f.zv, on = f.char === 'terra' && f.attackTimer > 0 && (z === 'H' || z === 'K' || z === 'DA' && f.atkN && (f.atkN - f.attackTimer) / f.atkN < 0.7); this.tRock.visible = on; if (on) this.tRock.scale.setScalar(z === 'K' ? 1.9 : z === 'DA' ? 1.7 : 1); }
        const bl = lsb ? 1 : clamp01(pose.blade);
        const hs = f.heldItem && f.heldItem.type === 'FIRESTICK' && f.heldItem.st === 'held' ? f.heldItem : null;
        const lenK = hs ? (hs.len || 5) : 1;
        this.bladeG.visible = bl > 0.02;
        for (const m of this.bladeParts) m.visible = !hs && !m.userData.hide;
        this.blade.scale.y = Math.max(0.001, BLADE_LEN * bl * (hs ? lenK * 0.5 : 1));
        if (lsb) this.bladeG.rotation.x = LS_REST * (1 - clamp01(pose.blade));
        this.stickG.visible = !!hs;
        if (hs) f._stickAt = performance.now();                           // tells the item renderer this hand is drawing the stick
        if (hs) {
            const L = BLADE_LEN * lenK * 0.5 + 14;                          // visual length follows the remaining length
            this.stickK += (bl - this.stickK) * (1 - Math.exp(-dt * (bl > this.stickK ? 34 : 7)));   // slower on the way back: follow-through
            const rest = this.stickRot + Math.sin(this.t * 3) * 0.05;
            this.stickG.rotation.x = rest * (1 - this.stickK);
            this.stickG.rotation.z = (1 - this.stickK) * 0.12 + Math.sin(this.stickK * Math.PI) * 0.18;
            this.stickWood.scale.y = L; this.stickWood.position.y = -L / 2 + 8;
            this.stickWrap.position.y = 2;
            this.stickFlame.position.y = -L + 8;
            this.stickFlame.scale.setScalar(0.8 + lenK * 0.08);
            this.stickFlame.children[0].scale.y = 1 + Math.sin(this.t * 24) * 0.14;
        }
        this.aura.visible = pose.aura > 0.05;
        if (this.aura.visible) this.aura.material.opacity = 0.34 * clamp01(pose.aura);

        // trailing cloth / ribbons / cape
        if (this.sway.length) {
            const run = Math.min(1.1, Math.abs(f.vx) * 0.07), air = f.grounded ? 0 : Math.max(-0.5, Math.min(0.9, f.vy * 0.04));
            this.sway.forEach((g, i) => { const big = g.userData.kind === 'cape' ? 0.5 : 1; g.rotation.x = (0.18 + run * big + air * 0.5 + Math.sin(this.t * 4 + i * 1.7) * 0.08 * big); g.rotation.z = Math.sin(this.t * 3 + i) * 0.06; });
        }
        if (this.staffOrb) this.staffOrb.scale.setScalar(1 + Math.sin(this.t * 5) * 0.12);
        // Backstab cloak: no walking particles / aura for anyone (keeps invis clean)
        if (!(f.cloakT > 0)) tickDecor(this, dt);
        else if (this.decor && this.decor.parts) { for (const p of this.decor.parts) if (p.life > 0) { p.life = 0; p.mesh.visible = false; } }

        // little life in the always-on parts
        this.halo.rotation.z = this.t * 0.8;
        this.haloRing2.rotation.z = -this.t * 1.7;
        this.gem.scale.setScalar(1 + Math.sin(this.t * 4) * 0.08);

        // ---- state decoration
        this.#decorate(dt);
        this.root.updateMatrixWorld(true);
        // Cloaked: no body/blade trails that leak position. Melee slash ribbon only for the cloaked player on allowed melees (hat/cards/whip).
        if (!(f.cloakT > 0)) this.#emitTrails(atk, pose, dt);
        else if (this.mineCloak && atk && ['H', 'T', 'K', 'UG', 'SL', 'UP', 'DOWN', 'SIDE_LEFT', 'SIDE_RIGHT', 'JAB'].includes(atk.kind || f.attackKind)) this.#emitTrails(atk, pose, dt);
        else { for (const k in this.trails) this.trails[k].clear(); }
        for (const k in this.trails) this.trails[k].update(dt);
        this.#contactBlob(pos);
    }

    #contactBlob(pos) {
        const f = this.f;
        // a soft dark disc on the platform top while the fighter is above it
        const over = (f.x > this.stageL && f.x < this.stageR);
        const h = pos.y - this.stageTop;
        if (over && h > -10 && h < 420 && !this.f.isHanging) {
            this.blob.visible = true;
            this.blob.position.set(pos.x, this.stageTop + 0.4, 0);
            const s = 24 + Math.max(0, h) * 0.05;
            this.blob.scale.set(s, s * 0.5, 1);
            this.blob.material.opacity = clamp01(0.5 - h / 700);
        } else this.blob.visible = false;
    }

    setStageBounds(l, r, top) { this.stageL = l; this.stageR = r; this.stageTop = top; }

    #hideExtras() {
        this.shield.visible = false; this.grabBox.visible = false; this.stars.visible = false;
        this.lblHang.visible = false; this.lblStun.visible = false; if (this.lblName) this.lblName.visible = false; this.blob.visible = false;
        for (const k in this.trails) this.trails[k].update(0.016);
    }

    #decorate(dt) {
        const f = this.f;
        const T = this.t;
        // flicker while invincible (original: alpha 0.5 on alternate 4-frame blocks)
        const flick = f.invincibleTimer > 0 && Math.floor(f.invincibleTimer / 4) % 2 === 0;
        const opacity = flick ? 0.5 : 1;
        if (opacity !== this._lastOp) { this._lastOp = opacity; const tr = opacity < 0.999; for (const m of this.mats) { m.opacity = opacity; m.transparent = tr; } }       // opaque materials sort and fill far cheaper than transparent ones

        // greyed while stunned / grabbed / dizzy
        const grey = (f.hitstun > 0 || f.dizzyTimer > 0 || (f.clashStunTimer > 0 && !f.sprawl) || f.grabbedBy !== null) ? 1 : 0;
        this.greyAmt += (grey - this.greyAmt) * (1 - Math.exp(-dt * 30));
        const wantWhite = f.attackHeld ? clamp01(f.meleeCharge / 102) : 0;       // charging a melee: fade toward white
        this.whiteAmt += (wantWhite - this.whiteAmt) * (1 - Math.exp(-dt * 12));
        const wa = this.whiteAmt * 0.78;
        for (const t of this.tintables) {
            t.m.color.copy(t.base).lerp(t.grey, this.greyAmt);
            t.m.emissive.copy(t.emis).multiplyScalar(1 - this.greyAmt * 0.85);
            if (wa > 0.005) { t.m.color.lerp(WHITE, wa); t.m.emissive.lerp(WHITE, wa * 0.55); }
            if (this.mineCloak) { t.m.color.lerp(YELLOW, 0.75); t.m.emissive.copy(YELLOW).multiplyScalar(1.1); }
        }
        // fully charged: a glisten in the fighter's colour
        if (f.attackHeld && f.meleeCharge >= 102 && this.fx) {
            this.glintT -= dt;
            if (this.glintT <= 0) {
                this.glintT = 0.5;
                const c = this.root.position;
                this.fx.star(c.clone(), 70, this.baseColor, 0.28);
                this.fx.ring(c.clone(), 6, 76, 0.32, this.baseColor, 'screen');
                this.fx.sparks(c.clone(), '#ffffff', 8, 240, 0.4);
            }
        } else this.glintT = 0;

        // shield bubble: radius follows the remaining shield exactly like the original
        if (f.isShielding) {
            const r = (f.shieldHealth / f.maxShieldHealth) * 52 + 10;
            this.shield.layers.set(0);
            this.shield.visible = true;
            this.shield.scale.setScalar(r);
            this.shield.position.set(0, 0, 0);
            this.shield.material.uniforms.uT.value = T;
            this.shield.material.uniforms.uPow.value = 0.8 + Math.sin(T * 14) * 0.08;
        } else this.shield.visible = false;

        // Grab / suplex hold highlight: only when the hitbox setting is on
        this.grabBox.visible = getHitboxes() && f.grabbedBy !== null;
        if (this.grabBox.visible) this.grabBox.material.opacity = 0.2 + Math.sin(T * 12) * 0.05;

        this.lblHang.visible = f.isHanging;
        this.lblStun.visible = f.clashStunTimer > 0 && !f.sprawl;
        // name tag: 3x size, black box, border + text in team/slot color
        {
            const show = f.active && !f.out;
            const name = (f.tagName || f.name || '').slice(0, 24);
            const col = f.color || '#e2e8f0';
            const key = name + '|' + col + '|' + (show ? 1 : 0);
            if (key !== this._nameKey) {
                this._nameKey = key;
                const c = this.lblName.userData.canvas;
                const g = c.getContext('2d');
                g.clearRect(0, 0, c.width, c.height);
                if (name) {
                    let fs = 52; g.font = `800 ${fs}px Inter, system-ui, sans-serif`;
                    g.textAlign = 'center'; g.textBaseline = 'middle';
                    let tw = Math.ceil(g.measureText(name).width);
                    if (tw > c.width - 80) { fs = Math.floor(fs * (c.width - 80) / tw); g.font = `800 ${fs}px Inter, system-ui, sans-serif`; tw = Math.ceil(g.measureText(name).width); }   // long names shrink to fit instead of being cut and squashed
                    const padX = 28, padY = 16;
                    const boxW = tw + padX * 2, boxH = 52 + padY * 2;
                    const bx = (c.width - boxW) / 2, by = (c.height - boxH) / 2;
                    // black fill box
                    g.fillStyle = 'rgba(0,0,0,0.88)';
                    g.beginPath();
                    const r = 12;
                    g.moveTo(bx + r, by); g.arcTo(bx + boxW, by, bx + boxW, by + boxH, r);
                    g.arcTo(bx + boxW, by + boxH, bx, by + boxH, r);
                    g.arcTo(bx, by + boxH, bx, by, r); g.arcTo(bx, by, bx + boxW, by, r);
                    g.closePath(); g.fill();
                    // colored outline matching the font
                    g.lineWidth = 5; g.strokeStyle = col;
                    g.stroke();
                    // name text in the same color
                    g.fillStyle = col;
                    g.fillText(name, c.width / 2, c.height / 2 + 1);
                }
                this.lblName.material.map.needsUpdate = true;
                this.lblName.scale.set(270, 45, 1);        // always the canvas's own 6:1 shape, so the text is never stretched
            }
            this.lblName.visible = show && !!name && !S.intro;
            // hang/stun labels sit above the bigger name plate
            this.lblHang.position.y = show && name ? 96 : 52;
            this.lblStun.position.y = show && name ? 96 : 52;
        }
        this.stars.visible = f.dizzyTimer > 0;
        if (this.stars.visible) {
            this.stars.children.forEach((s, i) => {
                const a = T * 5.5 + i * (Math.PI * 2 / 3);
                s.position.set(Math.cos(a) * 15, Math.sin(a * 2) * 2.2, Math.sin(a) * 9);
                s.rotation.y = a * 2; s.rotation.x = a;
            });
        }
        if (this.light) this.light.intensity = 2.5e4 * (flick ? 0.5 : 1);
    }


    // ============================================================ Bulwark's great sword
    /** Poses for the sword: carried over the back while moving, keyframed 1-second melees (very slow wind-up, then the fast swing), the riposte guard / stab. Sets this.bwA (blade angle) and the arms/body in `pose`. */
    #bwPose(atk, pose, dt) {
        const f = this.f;
        const rip = f.riposteT > 0 || f.stabT > 0 || f.riposteAfter > 0;
        const pound = f.char === 'bulwark' && f.sx && f.sx.k === 'pound' && !atk;               // his Down-F on the ground is the same plunge, timed to its wind-up
        const busy = true;                                              // the sword is always carried over the shoulder, standing still too
        const free = pound || (atk && atk.bw) || !(f.specialKind || f.swordRide || f.isRolling || f.hitstun > 0 || f.grabbedBy || f.isHanging || f.dizzyTimer > 0);
        this.swK += ((busy && free ? 1 : 0) - this.swK) * (1 - Math.exp(-dt * 14));
        const k = this.swK;
        const CARRY = [125, 18, 95, -67];                                          // arm raised behind the shoulder, blade 23 degrees above horizontal, pointing back
        let tgt = CARRY.slice(), body = null, a = CARRY[3];
        if ((atk && atk.bw) || pound) {
            const T = atk && atk.tk ? TIDE_KEYS[atk.tk] : BW_KEYS[atk && atk.bk ? 'BACK' : pound ? 'DOWN' : atk.kind === 'UP' ? 'UP' : atk.kind === 'DOWN' ? 'DOWN' : 'SIDE'];
            const W = 20, pt = f.sx ? f.sx.t : 0, fr = pound ? Math.min(60, pt < W ? 38 * pt / W : 38 + (pt - W) * 1.7) : atk.fr;
            const v = bwEval(T, fr);
            tgt = [v[0], v[1], v[2], v[3]]; a = v[3]; body = v;
            pose.lean = v[4]; pose.torsoY = v[5]; pose.twist = v[6]; pose.dy = v[7]; pose.fwd = v[8]; pose.lHx = v[9]; pose.rHx = v[10]; pose.lK = v[11]; pose.rK = v[12]; pose.headX = v[13];
            pose.rSx = v[0] - 8; pose.rSz = v[1] * 0.5; pose.rE = v[2]; pose.lSx = v[0]; pose.lSz = v[1]; pose.lE = v[2];
            pose.blade = 0; pose.aura = Math.max(pose.aura, 0.2);
            if (atk && atk.po) for (const q in atk.po) pose[q] = (q === 'fwd' || q === 'dy') ? pose[q] + atk.po[q] : atk.po[q];
            this.bwFr = pound ? -1 : atk.fr;
        } else if (rip) {
            tgt = [pose.lSx, pose.lSz, pose.lE, f.stabT > 0 ? 86 : 32]; a = tgt[3]; pose.blade = 0;
            pose.rSx = pose.lSx - 6; pose.rE = pose.lE; this.bwFr = -1;
        } else {
            pose.lSx = lerp(pose.lSx, CARRY[0], k); pose.lSz = lerp(pose.lSz, CARRY[1], k); pose.lE = lerp(pose.lE, CARRY[2], k);
            this.bwFr = -1;
        }
        this.bwA = a; this.bwOn = (atk && atk.bw) || rip || pound ? 1 : 0;
    }

    /** Aims the blade along the wanted angle (sagittal plane, 0 = up, 90 = forward), whatever the arm does, and keeps its tip on the floor when it would dig in. */
    /** Tide's trident melees: keyframed like Bulwark's sword (TIDE_KEYS), with the spin / lunge / breakdance layered on top */
    #tideMelee(f, u) {
        const v = f.zv, n = f.atkN || 24, Sg = (a, b) => smooth(seg(u, a, b));
        const tk = v === 'K' ? 'K' : v === 'UG' || v === 'UA' ? 'UG' : v === 'DA' ? 'DA' : v === 'DG' ? 'DG' : 'H';
        const r = { w: 1, kind: 'ZM', u, o: {}, bw: true, tk, fr: u * n, spinYaw: 0, po: {} };
        if (v === 'K') r.spinYaw = Math.PI * Sg(0.08, 0.3) * (1 - Sg(0.7, 0.95));                   // a 180 degree spin, slicing behind
        else if (v === 'T') { const l = Sg(0.15, 0.34) * (1 - Sg(0.55, 0.85)); r.po.fwd = 16 * l; r.po.rHx = 44 * l + 12; r.po.lHx = -30 * l; r.po.rK = 12; r.po.lK = 40 * l + 10; }      // the lunge is only an animation
        else if (v === 'DG') {                                                                       // breakdance: down on the hands, legs windmilling
            const dn = Sg(0.08, 0.2) * (1 - Sg(0.86, 1)), p = u * 46;
            r.spinYaw = Math.PI * 6 * Sg(0.18, 0.84);
            r.po.pitch = -78 * dn; r.po.dy = -10 * dn; r.po.rHx = 100 * Math.sin(p) * dn; r.po.lHx = -100 * Math.sin(p) * dn; r.po.rK = 20 + 20 * Math.cos(p) * dn; r.po.lK = 20 - 20 * Math.cos(p) * dn;
        }
        return r;
    }

    #bwAim(dt) {
        const f = this.f, sw = this.bwSw, k = this.swK;
        if (k < 0.01) { sw.quaternion.setFromEuler(BW_REST); return; }
        this.root.updateMatrixWorld(true);
        const wr = this.armL.wr, q = this._q1 || (this._q1 = new THREE.Quaternion()), q2 = this._q2 || (this._q2 = new THREE.Quaternion());
        const D = this._d || (this._d = new THREE.Vector3()), H = this._h || (this._h = new THREE.Vector3()), Tp = this._tp || (this._tp = new THREE.Vector3());
        if (this.bwAc === undefined) this.bwAc = this.bwA;
        { const dl = ((this.bwA - this.bwAc + 540) % 360) - 180; this.bwAc += dl * (1 - Math.exp(-dt * (this.bwOn ? 60 : 14))); }       // always the short way round
        const a = (this.bwOn ? this.bwA : this.bwAc) * D2R;
        D.set(0, Math.cos(a), Math.sin(a));
        this.tilt.getWorldQuaternion(q); D.applyQuaternion(q);
        wr.getWorldPosition(H);
        const L = this.bwLen || 100;
        let drag = false;
        if (f.grounded && this.bwOn && this.bwFr >= 0) {                      // the point must not go through the floor: it drags along it instead
            const dyMin = (this.stageTop + 1.5 - H.y) / L;
            if (dyMin > -0.98 && D.y < dyMin) {
                const hz = Math.hypot(D.x, D.z) || 1, hw = Math.sqrt(1 - dyMin * dyMin);
                D.x = D.x / hz * hw; D.z = D.z / hz * hw; D.y = dyMin; drag = true;
            }
        }
        wr.getWorldQuaternion(q2).invert(); D.applyQuaternion(q2).normalize();
        const qa = this._q3 || (this._q3 = new THREE.Quaternion()), qr = this._q4 || (this._q4 = new THREE.Quaternion());
        qa.setFromUnitVectors(BW_UP, D); qr.setFromEuler(BW_REST);
        sw.quaternion.copy(qr).slerp(qa, k);
        this.root.updateMatrixWorld(true);
        const tip = this.bwTipM; if (tip) { tip.getWorldPosition(Tp); this.bwLen = Math.max(40, Tp.distanceTo(H)); }
        this.bwDrag = drag ? Tp.clone() : null;
    }

    /** Effects of the Bulwark melees: a bright crescent on the fast part, sparks while the point drags the floor, a shock ring on the slam. */
    #bwAttackFx(a, dt) {
        const fx = this.fx; if (!fx || lowGfx() || a.tk) return;   // Low: the sword pose is enough; skip drag sparks and slam dust
        const f = this.f, fr = a.fr, col = this.baseColor, fired = this.firedAtk;
        const once = (key, c) => { if (!fired[key] && c) { fired[key] = true; return true; } return false; };
        if (this.bwDrag && a.kind !== 'UP' && fr < 52) {                                         // grinding along the ground
            this._spk = (this._spk || 0) + dt;
            if (this._spk > 0.04) { this._spk = 0; const p = this.bwDrag.clone(); p.y = this.stageTop + 1; fx.sparks(p, '#fbbf24', 3, 190, 0.28, 'up'); fx.sparks(p, '#ffffff', 1, 120, 0.2, 'up'); }
        }
        if (once('go', fr >= 38)) { const tp = this.bwTipM.getWorldPosition(new THREE.Vector3()); fx.sparks(tp, '#e2e8f0', 8, 260, 0.3); }
        if (a.kind === 'DOWN' && once('slam', fr >= 45)) {
            const tp = this.bwTipM.getWorldPosition(new THREE.Vector3());
            if (f.grounded) { const g = new THREE.Vector3(tp.x, this.stageTop + 1, 0); fx.ring(g, 6, 150, 0.45, col, 'ground'); fx.sparks(g, '#fbbf24', 18, 320, 0.45, 'up'); fx.star(g.clone().add(new THREE.Vector3(0, 14, 0)), 60, '#ffffff', 0.18); }
            else { fx.ring(tp, 6, 80, 0.3, col, 'screen'); fx.sparks(tp, '#fbbf24', 10, 240, 0.3); }
        }
    }

    // ============================================================ effects tied to the animation
    #attackFx(a, dt) {
        const fx = this.fx; if (!fx || lowGfx()) return;   // Low: skip extra slash sparks; Medium/High keep them
        const f = this.f;
        const u = a.u;
        const fired = this.firedAtk;
        const sf = f.facing;
        const col = this.baseColor;
        const mark = (k, thr) => { if (!fired[k] && u >= thr) { fired[k] = true; return true; } return false; };
        const c = this.root.position; // fighter centre (render)

        if (a.kind === 'JAB' && mark('ring', 0.3)) {
            fx.ring(c.clone(), 8, 96, 0.3, col, 'screen');
            fx.ring(c.clone(), 4, 64, 0.22, '#ffffff', 'screen');
            fx.sparks(c.clone(), '#bae6fd', 12, 280, 0.32);
        }
        if (a.kind === 'UP' && mark('arc', 0.15)) {
            const sh = this.armR.sh.getWorldPosition(new THREE.Vector3());
            fx.crescent(sh, sf, -135, 100, 62, 22, col, 0.34);
            fx.sparks(sh, '#bae6fd', 8, 220, 0.3);
        }
        if (a.kind === 'UP' && mark('apex', 0.46)) {
            const hand = this.armR.wr.getWorldPosition(new THREE.Vector3());
            fx.ring(hand, 6, 44, 0.26, col, 'screen');
            fx.star(hand, 40, '#ffffff', 0.16);
        }
        if ((a.kind === 'SIDE_LEFT' || a.kind === 'SIDE_RIGHT') && mark('arc', 0.26)) {
            const sh = this.armR.sh.getWorldPosition(new THREE.Vector3());
            fx.crescent(sh, a.kind === 'SIDE_RIGHT' ? 1 : -1, 118, -88, 64, 26, col, 0.36);
            fx.sparks(sh, '#bae6fd', 10, 240, 0.3);
        }
        if (a.kind === 'DOWN') {
            if (mark('stomp', 0.3)) {
                const foot = this.legR.ank.getWorldPosition(new THREE.Vector3());
                const grounded = f.grounded;
                if (grounded) { fx.ring(new THREE.Vector3(c.x, this.stageTop + 1, 0), 6, 110, 0.38, col, 'ground'); fx.sparks(new THREE.Vector3(c.x, this.stageTop + 2, 0), '#bae6fd', 12, 260, 0.35, 'up'); }
                else { fx.ring(foot.clone().add(new THREE.Vector3(0, -8, 0)), 6, 54, 0.3, col, 'screen'); fx.sparks(foot, '#bae6fd', 10, 240, 0.3, 'down'); }
                fx.star(foot, 44, '#ffffff', 0.15);
            }
        }
        if (a.kind === 'LUNGE' && mark('go', 0.01)) {
            fx.ring(c.clone(), 5, 52, 0.28, col, 'screen');
            fx.sparks(c.clone(), '#bae6fd', 12, 280, 0.32);
            fx.star(c.clone(), 46, '#ffffff', 0.16);
        }
    }

    onTeleport(pos) {
        for (const k in this.trails) this.trails[k].clear();
        this.tumble = 0;
        this.cur.spin = 0;
        if (this.fx && S.gameState !== 'start') this.fx.respawn(pos.clone(), this.baseColor);
    }

    #emitTrails(atk, pose, dt) {
        const f = this.f;
        const T = this.trails;
        const get = (o) => o.getWorldPosition(new THREE.Vector3());
        const low = lowGfx();
        // Low: no blade ribbon. Foot / body ribbons at half rate. Med / High: full.
        if (!low) {
            if (this.bwOn && this.bwTipM && this.bwFr >= 38 && this.bwFr <= 56) {
                T.blade.setColor(this.baseColor, 3);
                T.blade.push(get(this.bwBaseM), get(this.bwTipM));
            }
            if (this.bladeG.visible && pose.blade > 0.35) {
                T.blade.setColor(this.baseColor, 2.4);
                T.blade.push(get(this.bladeBaseM), get(this.bladeTipM));
            }
        }
        this._trailTick = (this._trailTick || 0) + 1;
        const footBodyOk = !low || (this._trailTick % 2 === 0);   // Low: 50% of samples
        if (footBodyOk && atk && atk.kind === 'DOWN' && atk.st > 0.2) {
            T.footR.push(get(this.legR.ank), get(this.legR.kn));
            T.footL.push(get(this.legL.ank), get(this.legL.kn));
        }
        const fast = f.isGrabDashing || (atk && atk.kind === 'LUNGE');
        if (footBodyOk && fast) {
            const c = this.root.position;
            const sp = Math.hypot(f.vx, f.vy) || 1;
            const nx = -(-f.vy) / sp, ny = f.vx / sp;
            const w = 11;
            T.body.setColor(f.isGrabDashing ? '#ef4444' : this.baseColor, 1.7);
            T.body.push(new THREE.Vector3(c.x + nx * w, c.y + ny * w, 0), new THREE.Vector3(c.x - nx * w, c.y - ny * w, 0));
        }
    }

    dispose() { this.scene.remove(this.root); disposeDecor(this); }
}

// Renderer, camera, lights and post-processing. The camera always looks at the centre of
// the map, so the middle of the screen is the middle of the map (and the aim matrix,
// which the original measured from the screen centre, behaves identically).
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { S, WORLD, STAGE, BLAST_ZONES, p1, p2, fighters, mouse, dramaticZoom, updateAimMatrix } from '../gameCore.js';
import { CX, CY, wx, wy, lerp, smooth, clamp01, syncSpace } from './space.js';
import { buildStage } from './stage.js';
import { FighterModel } from './fighterModel.js';
import { Effects } from './effects.js';
import { ImpactRings } from './impactRings.js';
import { ItemsView } from './items.js';
import { ModeFx } from './modeFx.js';
import { getReduceFlash, getGfx, getZoom, particleScale, lowGfx } from '../gfx.js';
import { Showcase } from './showcase.js';

const FOV = 38;
const PITCH = 7 * Math.PI / 180;   // slight look-down so the platform top reads in 3D

export class View {
    constructor(canvas) {
        this.canvas = canvas;
        const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
        r.localClippingEnabled = true;            // the Horizon stage splits into clipped pieces
        this.pr = Math.min(window.devicePixelRatio || 1, 2);
        r.setPixelRatio(this.pr);
        this.q = (window.matchMedia && matchMedia('(pointer:coarse)').matches) ? 2 : 1;  // start a step down; auto can climb if smooth this.ft = 0; this.inMatch = undefined;
        r.outputColorSpace = THREE.SRGBColorSpace;
        r.toneMapping = THREE.ACESFilmicToneMapping;
        r.toneMappingExposure = 1.05;
        r.shadowMap.enabled = true;
        r.shadowMap.type = THREE.PCFShadowMap;

        const scene = this.scene = new THREE.Scene();
        scene.background = new THREE.Color(0x060913);
        scene.fog = new THREE.FogExp2(0x060913, 0.00009);

        this.camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 50, 20000);
        this.baseTarget = new THREE.Vector3();
        this.basePos = new THREE.Vector3();
        this.zoomDist = 3000;
        this.camTarget = new THREE.Vector3();     // smoothed camera focus (between the two fighters)
        this.camDist = 0;                         // smoothed camera distance (0 = not initialised)
        this.v2 = new THREE.Vector3();

        // ---- lights
        const hemi = this.hemi = new THREE.HemisphereLight(0x8fb4ff, 0x1a1033, 1.15);
        scene.add(hemi);
        const key = this.key = new THREE.DirectionalLight(0xdbeafe, 2.6);
        key.position.set(-900, 1500, 1200);
        key.target.position.set(0, -150, 0);
        key.castShadow = true;
        key.shadow.mapSize.set(2048, 2048);
        const sc = key.shadow.camera;
        sc.left = -1500; sc.right = 1500; sc.top = 1000; sc.bottom = -1000; sc.near = 100; sc.far = 4500;
        key.shadow.bias = -0.0004; key.shadow.normalBias = 1.2;
        scene.add(key, key.target);
        const rim = this.rim = new THREE.DirectionalLight(0x8b5cf6, 1.6);
        rim.position.set(1100, 600, -1400);
        scene.add(rim);
        this.dl = new THREE.PointLight(0xffffff, 0, 900, 1.3); scene.add(this.dl);      // impact-frame light: always in the scene (intensity 0) so toggling it never recompiles shaders
        this.streak = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }));
        this.streak.visible = false; this.streak.renderOrder = -1; scene.add(this.streak);      // final blow: the white speed line behind the victim (unlit, so it never changes the lighting)

        // ---- world
        this.stage = buildStage(scene);
        this.fx = new Effects(scene);
        this.fx.setStageTop(this.stage.topY);
        this.fx.flames.K = (innerHeight || 600) * this.pr / (2 * Math.tan(FOV * Math.PI / 360));
        this.models = fighters.map((f, i) => this.makeModel(f, i));
        this.fx.models = this.models;
        this.impact = new ImpactRings();
        this.items = new ItemsView(scene);
        this.modeFx = new ModeFx(scene);
        this.arenaVersion = S.arenaVersion || 0;
        this.themeName = null;
        this.showcase = new Showcase(this);        // the start menu's cinematic
        this._demo = false;

        // ---- post
        const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
        this.composer = new EffectComposer(r, rt);
        this.composer.addPass(new RenderPass(scene, this.camera));
        this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 0.92);
        this.composer.addPass(this.bloom);
        this.composer.addPass(new OutputPass());
        this.applyTheme();
        window.addEventListener('cbg-rf', () => this.applyTheme());

        this.clientX = window.innerWidth / 2;
        this.clientY = window.innerHeight / 2;
        this.ray = new THREE.Raycaster();
        this.plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
        this.hit = new THREE.Vector3();
        this.clock = 0;
        this.resize();
        window.addEventListener('resize', () => this.resize());
        window.addEventListener('cbg-gfx', () => { this.q = 0; this.qT = 0; this.applyQuality(); });
    }

    makeModel(f, i) {
        const m = new FighterModel(this.scene, f, { variant: i === 0 ? 'hero' : 'rival', fx: this.fx, light: i < 2 && getGfx() !== 'low' });
        m.setStageBounds(STAGE.x, STAGE.x + STAGE.width, this.stage.topY);
        if (this.inMatch === false) m.root.visible = false;
        return m;
    }

    /** the arena changed (1v1 <-> custom match) or a fighter changed colour (teams): rebuild what depends on it */
    syncWorld() {
        if ((S.arenaVersion || 0) !== this.arenaVersion) {
            this.arenaVersion = S.arenaVersion || 0;
            syncSpace();
            this.scene.remove(this.stage.root);
            { const seen = new Set(), killTex = (m) => { for (const k in m) { const v = m[k]; if (v && v.isTexture && !seen.has(v)) { seen.add(v); v.dispose(); } } };      // the old arena's GPU memory goes back (it used to pile up with every map change)
              this.stage.root.traverse(o => { if (o.geometry && !seen.has(o.geometry)) { seen.add(o.geometry); o.geometry.dispose(); } const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) if (!seen.has(m)) { seen.add(m); killTex(m); m.dispose(); } });
              if (this.stage.sky && this.stage.sky.isTexture) this.stage.sky.dispose(); }
            this.stage = buildStage(this.scene);
            this.fx.setStageTop(this.stage.topY);
            this.models.forEach((m, i) => m.setStageBounds(STAGE.x, STAGE.x + STAGE.width, this.stage.topY));
            this.camDist = 0;
            this.applyTheme();
            this.applyQuality();
            for (const g of this.stage.rocks) g.visible = this.inMatch !== false && !lowGfx();
        }
        fighters.forEach((f, i) => {
            const m = this.models[i];
            if (m.builtColor !== f.color || m.builtChar !== f.char) { m.dispose(); this.models[i] = this.makeModel(f, i); this.fx.models = this.models; }
        });
    }

    /** Frontier is the dark neon night; Horizon is a bright morning valley (sky, haze, warm sun, softer bloom) */
    applyTheme() {
        const hz = this.stage.theme === 'horizon', sc = this.stage.sc || 1, scene = this.scene, r = this.renderer;
        if (hz) {
            scene.background = this.stage.sky;
            scene.fog = new THREE.FogExp2(0xdbe8f3, 0.00009 / sc);
            this.hemi.color.set(0xdcecff); this.hemi.groundColor.set(0xf2e2c4); this.hemi.intensity = 1.55;
            this.key.color.set(0xfff0d0); this.key.intensity = 3.0;
            this.rim.color.set(0xbcd6ff); this.rim.intensity = 0.7;
            r.toneMappingExposure = 0.95;
            this.bloom.strength = 0.2; this.bloom.threshold = 1.0;
            this.camera.far = 70000;
        } else if (this.stage.theme === 'sunny') {
            scene.background = this.stage.sky;
            scene.fog = new THREE.FogExp2(0xcfe6f7, 0.00007);
            this.hemi.color.set(0xdcecff); this.hemi.groundColor.set(0x9bd47a); this.hemi.intensity = 1.6;
            this.key.color.set(0xfff0c8); this.key.intensity = 3.1;
            this.rim.color.set(0xbcd6ff); this.rim.intensity = 0.6;
            r.toneMappingExposure = 0.95;
            this.bloom.strength = 0.18; this.bloom.threshold = 1.0;
            this.camera.far = 20000;
        } else if (this.stage.theme === 'lava') {
            scene.background = this.stage.sky;
            scene.fog = new THREE.FogExp2(0x3a0d08, 0.00006 / sc);
            this.hemi.color.set(0xff9a5a); this.hemi.groundColor.set(0x5a1408); this.hemi.intensity = 0.95;
            this.key.color.set(0xffc89a); this.key.intensity = 2.2;
            this.rim.color.set(0xff4a1a); this.rim.intensity = 2.0;
            r.toneMappingExposure = 1.0;
            this.bloom.strength = 0.6; this.bloom.threshold = 0.9;
            this.camera.far = 70000;
        } else {
            scene.background = new THREE.Color(0x060913);
            scene.fog = new THREE.FogExp2(0x060913, 0.00009);
            this.hemi.color.set(0x8fb4ff); this.hemi.groundColor.set(0x1a1033); this.hemi.intensity = 1.15;
            this.key.color.set(0xdbeafe); this.key.intensity = 2.6;
            this.rim.color.set(0x8b5cf6); this.rim.intensity = 1.6;
            r.toneMappingExposure = 1.05;
            this.bloom.strength = 0.5; this.bloom.threshold = 0.92;
            this.camera.far = 20000;
        }
        if (getReduceFlash()) { for (const l of [this.hemi, this.key, this.rim]) l.intensity *= 0.8; this.bloom.strength *= 0.45; r.toneMappingExposure *= 0.9; }       // reduce flashing lights: dimmer lights and glow
        this.camera.updateProjectionMatrix();
    }

    /** Final-blow impact frame: the whole world goes pitch black. Only the white streak behind the victim and the air rings (drawn on their own canvas) are left. */
    /** Final-blow impact frame: the world goes black. The only light left is a hard white pool around the victim, so just the ground near them, the fighters and the rings show. A white streak (unlit) runs behind the victim the way they fly. */
    impactDark() {
        let on = false, e = 0;
        if (S.replay) { on = S.kcImpT > 0; e = 1.2 - S.kcImpT; } else { on = S.gameState === 'playing' && S.kcVis > 0 && !!S.kcFull; e = (S.kcDur || 1.2) - Math.max(0, S.kcT || 0); }
        const def = on ? fighters[S.kcDef] : null, m = def && this.models.find(x => x.f === def);
        on = on && !!m;
        if (on && this.streak) {
            const H = def.height || 70, kx = S.kcVx || 0, ky = -(S.kcVy || 0), kl = Math.hypot(kx, ky) || 1, ux = kx / kl, uy = ky / kl, L = 6000;
            const grow = Math.min(1, e / 0.12), th = H * 0.25 * (0.6 + 0.4 * grow), fade = e > 1 ? Math.max(0, 1 - (e - 1) / 0.2) : 1;
            const st = this.streak; st.visible = true; st.material.opacity = fade;
            st.position.set(m.root.position.x + ux * (L / 2 - 20), m.root.position.y + uy * (L / 2 - 20), m.root.position.z - 70);
            st.rotation.set(0, 0, Math.atan2(uy, ux)); st.scale.set(L, th, 1);
        } else if (this.streak && this.streak.visible) this.streak.visible = false;
        if (on === !!this.dark) { if (on) this.#darkLight(m); return; }
        this.dark = on;
        const st = this.stage;
        if (on) {
            this._bg = this.scene.background; this._fog = this.scene.fog;
            this.scene.background = new THREE.Color(0x000000); this.scene.fog = null;
            for (const l of [this.hemi, this.key, this.rim]) { l._i = l.intensity; l.intensity = l === this.rim ? 0.9 : 0.08; }
            this.bloom.strength *= 0.4;
            if (st.decor) st.decor.visible = false; st.stars.visible = false; for (const g of st.rocks) g.visible = false;
            this.dl.intensity = 40; this.#darkLight(m);
        } else {
            for (const l of [this.hemi, this.key, this.rim]) if (l._i != null) l.intensity = l._i;
            if (st.decor) st.decor.visible = true; for (const g of st.rocks) g.visible = this.inMatch !== false && !lowGfx();
            if (this.dl) this.dl.intensity = 0;
            this.applyTheme(); this.applyQuality();
        }
    }
    #darkLight(m) { if (this.dl) this.dl.position.set(m.root.position.x, m.root.position.y + 40, 260); }

    applyQuality() {
        const g = getGfx(), dpr = window.devicePixelRatio || 1;
        const q = g === 'high' ? 0 : g === 'medium' ? 1 : g === 'low' ? 2 : this.q;       // auto uses the frame-time ladder
        const cap = g === 'high' ? Math.min(dpr, 1.5) : g === 'low' ? 1 : g === 'medium' ? Math.min(dpr, 1.15) : g === 'auto' ? Math.min(dpr, 1.15) : Math.min(dpr, 1.25);
        const pr = q >= 4 ? 0.75 : q >= 3 ? 1 : Math.min(cap, q >= 2 ? Math.min(cap, 1.25) : cap);
        if (pr !== this.pr) { this.pr = pr; this.renderer.setPixelRatio(pr); this.resize(); }
        const m = this.inMatch !== false;
        this._qLo = q >= 1;
        this.bloom.enabled = m && q < 1;
        const ms = q < 1 ? 4 : 0;                                   // the first step down also drops the 4x MSAA on the post-processing targets (a big fill-rate saving)
        if (this._ms !== ms) { this._ms = ms; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { if (t) { t.samples = ms; t.dispose(); } } }
        const sh = m && q < 1;                              // shadows only on highest quality step (big fill-rate save)
        if (this.renderer.shadowMap.enabled !== sh) { this.renderer.shadowMap.enabled = sh; this.key.castShadow = sh; this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); }
        this.stage.stars.visible = q < 3;
        const ps = particleScale();
        S.fxLod = ps != null ? ps : (q >= 3 ? 0.2 : q >= 2 ? 0.35 : q >= 1 ? 0.55 : 1);
        this.applyMapDetail();
    }

    /** Low: keep half of small background details (stars, extra clouds, small islands). Big Horizon features stay. */
    keepAlive() {          // three.js drops a shader program when the last material using it is disposed, so every effect that faded out and freed its material made the next one recompile (the random mid-fight hitch). Permanent never-disposed twins of each material in use keep every program alive.
        const grp = new THREE.Group(), seen = new Set(), geo = new THREE.PlaneGeometry(0.01, 0.01); this.__anch = grp;
        this.scene.traverse((o) => {
            if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.material || Array.isArray(o.material) || o.__anchor) return;
            const m = o.material, key = m.type + '|' + (m.isShaderMaterial ? m.vertexShader.length + ':' + m.fragmentShader.length : '') + '|' + m.side + '|' + m.vertexColors + '|' + m.fog + '|' + !!m.map + '|' + !!m.alphaMap + '|' + m.flatShading + '|' + m.toneMapped + '|' + m.transparent + '|' + m.blending;
            if (seen.has(key)) return; seen.add(key);
            try { const mesh = new THREE.Mesh(geo, m.clone()); mesh.__anchor = true; mesh.frustumCulled = false; mesh.position.set(0, -99999, 0); grp.add(mesh); } catch (e) {}
        });
        this.scene.add(grp);
    }

    applyMapDetail() {
        const low = lowGfx();
        const st = this.stage; if (!st) return;
        if (st.stars && st.stars.geometry && st.stars.geometry.attributes.position) {
            const n = st.stars.userData.fullCount || st.stars.geometry.attributes.position.count;
            st.stars.geometry.setDrawRange(0, low ? Math.max(1, Math.floor(n * 0.5)) : n);
        }
        for (const g of st.rocks || []) g.visible = this.inMatch !== false && !low;
        const list = st.details || [];
        const inMatch = this.inMatch !== false;
        for (let i = 0; i < list.length; i++) {
            const o = list[i];
            if (o === st.stars) continue;                         // stars use drawRange
            // menu already hides rocks; only budget small details
            if (o.userData && o.userData.detail) {
                o.visible = inMatch && !low;                          // Low: none of the dark floating rocks / islands / small details behind the arena
            }
        }
    }

    resize() {
        const w = window.innerWidth, h = window.innerHeight;
        this.renderer.setSize(w, h, false);
        this.composer.setSize(w, h);
        this.bloom.setSize(Math.ceil(w / 2), Math.ceil(h / 2));
        this.camera.aspect = w / h;
        this.camera.updateProjectionMatrix();
        this.w = w; this.h = h;
        if (this.fx && this.fx.flames) this.fx.flames.K = h * this.pr / (2 * Math.tan(FOV * Math.PI / 360));
    }

    /** distance at which the whole 3800x2100 map fills the view (like the original's scale-to-fit) */
    fitDistance() {
        const t = Math.tan(FOV * Math.PI / 360);
        const byH = (WORLD.height / 2) / t;
        const byW = (WORLD.width / 2) / (t * this.camera.aspect);
        return Math.max(byH, byW) * 1.05;
    }

    /**
     * Where the camera wants to be: framing the two fighters (zooming in when they are close,
     * out as they spread apart), never farther out than the whole map.
     */
    followGoal(out) {
        const d0 = this.fitDistance();
        const t = Math.tan(FOV * Math.PI / 360);
        const mode = getZoom();                                   // this player's own camera preference (never shared online)
        const me = fighters[S.mySlot || 0] || p1;
        const alive = (f) => f.active && !f.out;
        const big = WORLD.width / 3800;
        const lim = (v, m) => Math.max(-m, Math.min(m, v));
        const rk = S.replay && S.lastKO && fighters[S.lastKO.def] ? S.lastKO : null;         // replay: follow the killer and the one who got killed
        const spectate = !!(S.match && me && !alive(me) && !rk);   // you lost all stocks: frame whoever is still in
        if (mode === 'full' && !rk && !spectate) { out.set(0, 0, 0); return d0; }     // the whole map, always
        let pts;                                                  // [x, y] in render units; the box around them is what the camera frames
        let mx = 520, my = 380;                                   // breathing room
        if (rk) {
            pts = [[wx(fighters[rk.def].x), wy(fighters[rk.def].y)]];
            const kf = rk.att >= 0 ? fighters[rk.att] : null;
            if (kf) pts.push([wx(kf.x), wy(kf.y)]);
            mx = 420; my = 320;
        } else if (S.race && S.match && S.match.race && S.gameState !== 'start') {       // race: the camera only follows your own fighter, twice as far out (while watching a replay: whoever you picked)
            const sf = fighters[S.raceCam], fo = (S.replay && sf) || (alive(me) ? me : ((sf && alive(sf) && sf.active ? sf : null) || fighters.filter(alive).sort((a, b) => b.x - a.x)[0] || me));      // finished (despawned) racers follow whoever they picked
            pts = [[wx(fo.x), wy(fo.y)]]; mx = 416; my = 304;
        } else if (mode === 'stage' && !spectate) {
            const top = Math.min(STAGE.y - 380, ...(STAGE.platforms || []).map(p => p.y - 120));
            pts = [[wx(STAGE.x), wy(top)], [wx(STAGE.x + STAGE.width), wy(STAGE.y + STAGE.height + 140)]];
            const offStage = alive(me) && (me.x < STAGE.x - 20 || me.x > STAGE.x + STAGE.width + 20 || me.y > STAGE.y + 30 || me.y < top - 40);
            if (offStage) pts.push([wx(me.x), wy(me.y)]);          // you left the stage: widen to keep you and the stage in frame, then settle back
            mx = 260; my = 160;
        } else if (mode === 'player' && !spectate) {
            let near = null, nd = Infinity;
            for (const f of fighters) { if (f === me || !alive(f)) continue; const d = Math.hypot(f.x - me.x, f.y - me.y); if (d < nd) { nd = d; near = f; } }
            pts = [[wx(me.x), wy(me.y)]];
            if (near) pts.push([wx(near.x), wy(near.y)]);
            if (!alive(me) && !near) pts = [[wx(STAGE.x + STAGE.width / 2), wy(STAGE.y)]];
        } else {                                                  // all: every fighter still in the match (the original behaviour)
            let live = fighters.filter(alive);
            if (!live.length) live = [p1, p2];
            pts = live.map(f => [wx(f.x), wy(f.y)]);
        }
        const xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
        const ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys);
        const halfW = (bx - ax) / 2 + mx, halfH = (by - ay) / 2 + my;
        let dist = Math.max(halfH / t, halfW / (t * this.camera.aspect));
        const raceCam = !!(S.race && S.match && S.match.race);      // race: a fixed close-up (2.5x tighter than before), however long the track is
        dist = Math.min(d0, Math.max(raceCam ? 469 / t : d0 / 2.7 / (big > 1 ? 1.6 : 1), dist));
        out.set(lim((ax + bx) / 2, WORLD.width / 2), raceCam ? (ay + by) / 2 : lim((ay + by) / 2, WORLD.height / 2), 0);      // races can be far taller than the arena (Sunny Hill's lifts): never clamp the camera's height there
        return dist;
    }

    /** Position the camera for this frame (without shake). */
    /** pre-match cinematic (S.intro, driven by presentUI): orbit the map, then zoom to each spawn where a portal opens and the fighter steps out */
    introCam(dt) {
        const I = S.intro, t = Math.tan(FOV * Math.PI / 360);
        const smooth01 = (x) => x * x * (3 - 2 * x);
        if (!this._portal) {
            const g = new THREE.Group(), mk = (r, tube, c) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(2.4), toneMapped: false }));
            g.userData.r1 = mk(78, 7, '#ffffff'); g.userData.r2 = mk(54, 5, '#ffffff');
            g.userData.disc = new THREE.Mesh(new THREE.CircleGeometry(76, 40), new THREE.MeshBasicMaterial({ color: 0x05070d, transparent: true, opacity: 1, depthWrite: true }));
            g.add(g.userData.disc, g.userData.r1, g.userData.r2); g.visible = false; this.scene.add(g); this._portal = g;
        }
        const span = Math.min(STAGE.width + 700, 4600), cxm = wx(STAGE.x + STAGE.width / 2), cym = wy(STAGE.y);
        let pos, look;
        const pg = this._portal; pg.visible = false;
        for (let i = 0; i < this.models.length; i++) { const f = fighters[i], m = this.models[i]; if (!m) continue; m.root.visible = !!(f && f.active && I.rev && I.rev.includes(f.slot)); }
        if (I.phase === 'orbit') {
            const a = -0.9 + I.p * 2.4, R = span * 0.95, hgt = span * 0.42;
            pos = new THREE.Vector3(cxm + Math.sin(a) * R * 0.75, cym + hgt * (1.15 - 0.45 * I.p), Math.cos(a) * R);
            look = new THREE.Vector3(cxm, cym - 120, 0);
        } else {
            const f = fighters.find(q => q.slot === I.slot) || p1, m = this.models[fighters.indexOf(f)], p = I.p, e = smooth01(Math.min(1, p / 0.45));
            const fx0 = wx(f.x), fy0 = wy(f.y), side = (I.i % 2 ? -1 : 1);
            look = new THREE.Vector3(fx0, fy0 + 20 * e, 0);
            pos = new THREE.Vector3(fx0 + side * (260 - 160 * e), fy0 + 120 + 40 * (1 - e) + 30 * p, 760 - 330 * e);
            pg.position.set(fx0, fy0 + 6, -30); pg.rotation.y = 0;
            const open = smooth01(Math.min(1, p / 0.22)) * (1 - smooth01(Math.max(0, (p - 0.72) / 0.28)));
            pg.visible = open > 0.01; pg.scale.setScalar(Math.max(0.01, open) * 1.1);
            pg.userData.r1.material.color.set(f.color || '#38bdf8').multiplyScalar(2.4); pg.userData.r2.material.color.set(f.color || '#38bdf8').multiplyScalar(2.4);
            pg.userData.r1.rotation.z = p * 9; pg.userData.r2.rotation.z = -p * 12;
            pg.userData.disc.material.opacity = 1 - smooth01(Math.min(1, Math.max(0, (p - 0.35) / 0.2)));
            if (m && p > 0.26) { m.root.visible = true; const w = smooth01(Math.min(1, (p - 0.26) / 0.3)); m.root.position.z = -90 + 110 * w; m.root.scale.setScalar(0.4 + 0.6 * Math.min(1, w * 1.4)); f.vx = p < 0.62 ? 6 * (f.facing || 1) : 0; }                 // they walk out of the portal
            if (m && p <= 0.26) m.root.visible = false;
        }
        if (!this._iPos) { this._iPos = pos.clone(); this._iLook = look.clone(); }
        const k = 1 - Math.exp(-dt * (I.phase === 'orbit' ? 12 : 4.5));
        this._iPos.lerp(pos, k); this._iLook.lerp(look, k);
        this.zoomDist = this._iPos.distanceTo(this._iLook); this.basePos.copy(this._iPos);
        this.camera.position.copy(this._iPos); this.camera.lookAt(this._iLook); this.camera.updateMatrixWorld(true);
        this._introOn = true;
    }
    /** entrance through a portal (online start, sudden death): the fighter is not there beforehand, a ring opens, they step (walk) out, the ring closes */
    portalPass(dt) {
        const sm = (x) => x * x * (3 - 2 * x);
        if (!this._ports) this._ports = [];
        fighters.forEach((f, i) => {
            const m = this.models[i]; if (!m) return;
            let pg = this._ports[i];
            const en = f.entry;
            if (f.active && en && !S.intro) {                              // countdown entrance: a portal on the side opens, the fighter steps out and walks in, the portal closes
                if (!pg) {
                    pg = this._ports[i] = new THREE.Group();
                    const mk = (r, tube) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
                    pg.userData.r1 = mk(78, 7); pg.userData.r2 = mk(54, 5);
                    pg.userData.disc = new THREE.Mesh(new THREE.CircleGeometry(76, 40), new THREE.MeshBasicMaterial({ color: 0x05070d, transparent: true, depthWrite: true }));
                    pg.add(pg.userData.disc, pg.userData.r1, pg.userData.r2); this.scene.add(pg);
                }
                const t = en.t, op = sm(Math.max(0, Math.min(1, (t - (en.delay - 26)) / 26))) * (1 - sm(Math.max(0, Math.min(1, (t - (en.delay + 34)) / 26))));
                pg.visible = op > 0.01; pg.scale.setScalar(Math.max(0.01, op) * 1.15); pg.position.set(wx(en.x0), wy(f.y) + 6, -30);
                const col = new THREE.Color(f.color || '#38bdf8').multiplyScalar(2.4); pg.userData.r1.material.color.copy(col); pg.userData.r2.material.color.copy(col);
                pg.userData.r1.rotation.z = t * 0.12; pg.userData.r2.rotation.z = -t * 0.16; pg.userData.disc.material.opacity = 1;
                if (!f.entryHid) { const w = sm(Math.min(1, (t - en.delay) / 26)); m.root.position.z = -70 * (1 - w); m.root.scale.setScalar(0.55 + 0.45 * w); }
                f._pv = true; return;
            }
            if (f.active && f.portalT > 0 && !S.intro) {
                if (S.gameState === 'countdown') f.portalT = Math.max(0, f.portalT - dt * 60);
                const p = Math.min(1, 1 - f.portalT / (f.portalMax || 1));
                if (!pg) {
                    pg = this._ports[i] = new THREE.Group();
                    const mk = (r, tube) => new THREE.Mesh(new THREE.TorusGeometry(r, tube, 12, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
                    pg.userData.r1 = mk(78, 7); pg.userData.r2 = mk(54, 5);
                    pg.userData.disc = new THREE.Mesh(new THREE.CircleGeometry(76, 40), new THREE.MeshBasicMaterial({ color: 0x05070d, transparent: true, depthWrite: true }));
                    pg.add(pg.userData.disc, pg.userData.r1, pg.userData.r2); this.scene.add(pg);
                }
                const open = sm(Math.min(1, p / 0.22)) * (1 - sm(Math.max(0, (p - 0.72) / 0.28)));
                pg.visible = open > 0.01; pg.scale.setScalar(Math.max(0.01, open) * 1.1);
                pg.position.set(wx(f.x), wy(f.y) + 6, -30);
                const col = new THREE.Color(f.color || '#38bdf8').multiplyScalar(2.4); pg.userData.r1.material.color.copy(col); pg.userData.r2.material.color.copy(col);
                pg.userData.r1.rotation.z = p * 9; pg.userData.r2.rotation.z = -p * 12;
                pg.userData.disc.material.opacity = 1 - sm(Math.min(1, Math.max(0, (p - 0.35) / 0.2)));
                if (p < 0.26) m.root.visible = false;
                else { const w = sm(Math.min(1, (p - 0.26) / 0.3)); m.root.visible = true; m.root.position.z = -90 + 110 * w; m.root.scale.setScalar(0.4 + 0.6 * Math.min(1, w * 1.4)); f.vx = p < 0.62 ? 6 * (f.facing || 1) : 0; }
                f._pv = true;
            } else if (f._pv) { f._pv = false; if (pg) pg.visible = false; m.root.scale.setScalar(1); m.root.position.z = 0; if (!f.entry) f.vx = f.entry ? f.vx : 0; }
        });
    }
    introEnd() {
        this._introOn = false; this._iPos = null; this._iLook = null; if (this._portal) this._portal.visible = false;
        for (const m of this.models) { m.root.visible = true; m.root.scale.setScalar(1); m.root.position.z = 0; }
        for (const f of fighters) f.vx = 0;
        this.camDist = 0;
    }

    placeCamera(dt = 0.016) {
        if (S.intro) { this.introCam(dt); return; }
        if (this._introOn) this.introEnd();
        const d0 = this.fitDistance();
        const following = S.gameState === 'playing' || S.gameState === 'countdown' || !!S.replay;
        let goalDist = d0;
        const goal = this.v2.set(0, 0, 0);
        if (following) goalDist = this.followGoal(goal);
        const vic = S.gameState === 'gameover' && !S.replay && S.vic;
        if (vic) { const w = fighters.find(f => f.active && S.winnerSlots && S.winnerSlots.includes(f.slot)); if (w) { goal.set(wx(S.vic.x), wy(S.vic.y) + 70, 0); goalDist = d0 * (S.vic.n > 1 ? 0.2 : 0.13); } }
        if (!this.camDist) { this.camDist = goalDist; this.camTarget.copy(goal); }
        const k = 1 - Math.exp(-dt * (vic ? 5.5 : 3.2));
        this.camDist += (goalDist - this.camDist) * k;
        this.camTarget.lerp(goal, k);

        let target = this.baseTarget.copy(this.camTarget);
        let dist = this.camDist;
        if (dramaticZoom.active && !vic) {
            const kk = clamp01((dramaticZoom.currentZoom - 1) / (dramaticZoom.targetZoom - 1));
            const e = smooth(kk);
            target.set(wx(dramaticZoom.targetX) * e, wy(dramaticZoom.targetY) * e, 0);
            dist = d0 / dramaticZoom.currentZoom;
        }
        if (!vic && S.kcT > 0 && S.kcFull && fighters[S.kcDef]) {                // kill cam: push in on the victim
            const e = smooth(clamp01(Math.min(((S.kcDur || 1.2) - S.kcT) / 0.2, S.kcT / 0.25))), v = fighters[S.kcDef];
            target.x += (wx(v.x) - target.x) * e * 0.85; target.y += (wy(v.y) - target.y) * e * 0.85;
            dist /= 1 + 1.1 * e;
        }
        if (!vic && S.fin && S.fin.cam) {                                       // finisher: push in tight on the one speaking
            S.fin.z = Math.min(1, (S.fin.z || 0) + 0.04); const e = smooth(S.fin.z), fo = S.fin.f;
            target.x += (wx(fo.x) - target.x) * e * 0.95; target.y += (wy(fo.y) + 30 - target.y) * e * 0.95; dist /= 1 + (S.fin.zf != null ? S.fin.zf : 2.6) * e;
        } else if (S.fin) S.fin.z = 0;
        let orbit = 0, shiftX = 0;
        if (vic) {                                                      // circle the winner(s) for a few seconds, then settle at a slight angle with the winner on the right (the stats take the left)
            const u = Math.min(1, (performance.now() - S.vic.t0) / 5200), e = smooth(u);
            orbit = (1 - e) * -1.05 + e * -0.18; shiftX = e * dist * 0.22;
        }
        if (this.debugCam) { target.copy(this.debugCam.target); dist = this.debugCam.dist; }
        this.zoomDist = dist;
        if (vic) {
            let ph = PITCH * 0.7; if (S.vic.ch === 'ember') { const vt = (performance.now() - S.vic.t0) / 1000, sm = (x) => Math.max(0, Math.min(1, x)), a = sm((vt - 1.9) / 1), bk = sm((vt - 5.2) / 1); ph = ph + (1.3 - ph) * (a * a * (3 - 2 * a)) * (1 - bk * bk * (3 - 2 * bk)); } this.basePos.set(target.x + Math.sin(orbit) * Math.cos(ph) * dist, target.y + Math.sin(ph) * dist, Math.cos(orbit) * Math.cos(ph) * dist);
            this.camera.position.copy(this.basePos); target.x -= shiftX * Math.cos(orbit); target.z -= shiftX * Math.sin(orbit) * 0; this.camera.position.x -= shiftX * Math.cos(orbit); this.camera.lookAt(target);
        } else {
        this.basePos.set(target.x, target.y + Math.sin(PITCH) * dist, Math.cos(PITCH) * dist);
        this.camera.position.copy(this.basePos);
        this.camera.lookAt(target);
        }
        this.camera.updateMatrixWorld(true);
    }

    /** The Driller's finisher: the whole world becomes a flat warm paper-tone void with one flat ground running out to both side kill barriers, drawn with heavy ink outlines */
    syncPaper() {
        const on = (!!(S.fin && S.fin.paper) && S.gameState === 'playing') || (!!S.replay && !!S.replayPaper);
        if (on === !!this._paperOn) { if (on && !this.dark && this._pc) { this.scene.background = this._pc; this.scene.fog = null; this.stage.root.visible = false; } return; }
        this._paperOn = on;
        if (on) {
            if (!this._paperG) {
                const g = new THREE.Group(), W = BLAST_ZONES.right - BLAST_ZONES.left, top = wy(STAGE.y), cx = wx((BLAST_ZONES.left + BLAST_ZONES.right) / 2), ink = new THREE.LineBasicMaterial({ color: 0x1b1410 });
                const slab = new THREE.Mesh(new THREE.BoxGeometry(W, 400, 520), new THREE.MeshBasicMaterial({ color: 0xe9d3b4 })); slab.position.set(cx, top - 200, 0); g.add(slab);
                const edges = new THREE.LineSegments(new THREE.EdgesGeometry(slab.geometry), ink); edges.position.copy(slab.position); g.add(edges);
                for (let i = 0; i < 90; i++) {                                              // loose ink strokes on the ground and a few across the void
                    const x = cx + (Math.random() - 0.5) * W, z = (Math.random() - 0.5) * 460, l = 40 + Math.random() * 160;
                    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, top + 0.5, z), new THREE.Vector3(x + l, top + 0.5, z + (Math.random() - 0.5) * 12)]), ink));
                }
                for (let i = 0; i < 40; i++) {
                    const x = cx + (Math.random() - 0.5) * W, y = top + 200 + Math.random() * 3200, l = 120 + Math.random() * 500, a = (Math.random() - 0.5) * 0.25;
                    g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y, -300), new THREE.Vector3(x + Math.cos(a) * l, y + Math.sin(a) * l, -300)]), new THREE.LineBasicMaterial({ color: 0x8b6b4a, transparent: true, opacity: 0.45 })));
                }
                this._paperG = g; this.scene.add(g);
            }
            this._paperG.visible = true;
            this._pBg = this.scene.background; this._pFog = this.scene.fog; this._pStage = this.stage.root.visible;
            this._pc = new THREE.Color(0xf3e4cc); this.scene.background = this._pc; this.scene.fog = null; this.stage.root.visible = false;
        } else {
            if (this._paperG) { this.scene.remove(this._paperG); this._paperG.traverse(o => { if (o.geometry) o.geometry.dispose(); }); this._paperG = null; }
            this._pc = null; this.applyTheme(); this.stage.root.visible = true; if (false) { this.scene.fog = this._pFog; } this.stage.root.visible = this._pStage !== false;
        }
    }

    /** Convert the last known pointer position to world coordinates on the z = 0 play plane. */
    setPointer(clientX, clientY) { this.clientX = clientX; this.clientY = clientY; this.updateAim(); }

    updateAim() {
        if (mouse.touchMode) return;
        const ndc = this._ndc || (this._ndc = new THREE.Vector2()); ndc.set((this.clientX / this.w) * 2 - 1, -(this.clientY / this.h) * 2 + 1);
        this.ray.setFromCamera(ndc, this.camera);
        if (this.ray.ray.intersectPlane(this.plane, this.hit)) {
            mouse.worldX = this.hit.x + CX;
            mouse.worldY = CY - this.hit.y;
        }
    }

    /** race debris that is still off the right edge of the screen: where (0..1 down the screen) to draw its warning arrow */
    updateDebris() {
        const R = S.race, out = []; S.debrisMarks = out;
        if (!R || !R.shots || !(S.match && S.match.race)) return;
        for (const q of R.shots) { const p = this.v2.set(wx(q.x), wy(q.y), 0).project(this.camera); if (p.x > 0.97 && p.x < 40) out.push(Math.max(0.06, Math.min(0.94, -p.y * 0.5 + 0.5))); }
    }

    /** The aim matrix is measured from the player (the camera no longer sits on the map centre). */
    updateAimOrigin() {
        const me = fighters[S.mySlot || 0] || p1;
        const v = this.v2.set(wx(me.x), wy(me.y), 0).project(this.camera);
        mouse.originX = (v.x * 0.5 + 0.5) * this.w;
        mouse.originY = (-v.y * 0.5 + 0.5) * this.h;
        updateAimMatrix();
    }

    update(dt, alpha) {
        this.clock += dt;
        this.showcase.guard();
        const demo = this.showcase.active;
        if (demo !== this._demo) { this._demo = demo; this.showcase.show(demo); if (!demo) { this.showcase.release(); this.camDist = 0; } }
        this.syncWorld();
        if (demo) this.showcase.place(dt);
        else { this.placeCamera(dt); this.updateAim(); this.updateAimOrigin(); this.updateDebris(); }

        // screen shake (the original shook the canvas by up to +-shake/2 pixels)
        if (S.screenShake > 0 && !dramaticZoom.active) {
            const worldPerPx = (2 * this.zoomDist * Math.tan(FOV * Math.PI / 360)) / this.h;
            const sx = (Math.random() - 0.5) * S.screenShake * worldPerPx * 1.4;
            const sy = (Math.random() - 0.5) * S.screenShake * worldPerPx * 1.4;
            this.camera.position.x += sx; this.camera.position.y += sy;
            this.camera.updateMatrixWorld(true);
        }

        // adaptive quality ladder: measure the real frame time; below ~30 fps step down (bloom, then shadows, then resolution),
        // and step back up after a long smooth stretch
        this.ft = this.ft ? this.ft * 0.92 + dt * 0.08 : dt;
        this.qT = (this.qT || 0) + dt; this.upT = (this.upT || 0); this.sinceUp = (this.sinceUp || 99) + dt; this.upBlock = Math.max(0, (this.upBlock || 0) - dt);
        const auto = getGfx() === 'auto' && S.gameState === 'playing';
        if (auto && this.ft > 1 / 48 && this.q < 4 && this.qT > 0.4) {
            if (this.sinceUp < 12) this.upBlock = Math.min(240, (this.upBlock > 0 ? this.upBlock : 30) * 2);          // stepping up did not hold: wait longer before the next try
            this.q++; this.qT = 0; this.upT = 0; this.applyQuality();
        } else if (auto && this.q > 0) {                                      // smooth for a long stretch (near the screen's top speed, so 60 Hz screens count): try one step better
            if (this.ft < 1 / 52) this.upT += dt; else this.upT = Math.max(0, this.upT - dt * 2);
            if (this.upT > 15 && this.upBlock <= 0) { this.q--; this.upT = 0; this.qT = 0; this.sinceUp = 0; this.applyQuality(); }
        }

        // outside a match (menu / lobby) keep the scene light: no rocks, fewer stars, no fighters or shadows
        const inMatch = S.gameState !== 'start' || !!S.demo;
        if (inMatch !== this.inMatch) {
            this.inMatch = inMatch;
            for (const g of this.stage.rocks) g.visible = inMatch && !lowGfx();
            this.stage.stars.material.opacity = inMatch ? 0.95 : 0.6;
            this.applyQuality();
            for (const m of this.models) m.root.visible = inMatch;
            if (!inMatch) this.items.update(0, this.clock, this.models);
            this.scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
        }
        this.stage.update(this.clock, dt);
        this.modeFx.update(this.clock);
        if (inMatch) {
            S.detailLo = !!this._qLo || fighters.filter(x => x.active).length >= 5;      // many fighters / a slow device: tiny body details (fingers, studs, trim) are not drawn
            const farX = S.race ? this.camera.position.x : null;           // race: racers far out of view are neither animated nor drawn
            this.models.forEach((m, i) => { const f = fighters[i]; if (farX !== null && f && Math.abs(wx(f.x) - farX) > 7000) { m.root.visible = false; return; } m.update(dt, alpha, this.clock); });
            this.portalPass(dt);
            this.fx.update(dt, this.models);
            this.items.update(dt, this.clock, this.models);
        } else this.fx.clearEvents();

        // keep the shadow frustum centred on the action
        this.impactDark(); this.syncPaper();
        // hidden top-level groups skip the per-frame matrix walk (three still traverses invisible objects)
        for (const c of this.scene.children) c.matrixWorldAutoUpdate = c.visible;
        this.composer.render(dt);
        this.impact.render(this.renderer, this.camera, this.models);
    }
}

// Race tracks: every map has its own course (small and big versions of a theme share the look, not the track).
// A track is a chain of soft platforms [gap, rise (negative = up), width] after the start island; the last one is the finish island.
export const LIFT_TRAVEL = 2880;
export const BOX_W = 408;                    // glass cubes: 6 x the fighter's height (twice the old size); the platform under them is as wide                              // 4x: jumps and recoveries cannot reach the next level, you have to ride the lift
const START = { x: 300, y: 3125, w: 1300 };
const CH = {
    // Neon Sprint: a rhythm of short hops, then a long thin bridge between two pillars, a dive, and a final staircase
    frontier:   [[170, 0, 240], [190, -60, 200], [190, 60, 200], [210, -110, 160], [180, 0, 520], [200, 90, 140], [210, 0, 140], [230, -40, 140], [200, 110, 360], [190, -70, 220], [200, -80, 220], [200, -80, 220], [210, 60, 700]],
    // Skyline Climb: a tower of ledges zig-zagging upward, then a long glide down the other side
    big:        [[190, -90, 260], [210, -120, 200], [190, 0, 160], [210, -120, 200], [180, -110, 260], [230, -60, 140], [210, 100, 200], [200, 120, 200], [200, 100, 460], [220, 40, 160], [210, -30, 160], [230, 0, 160], [220, -80, 700]],
    // Cloud Hop: lots of little clouds, every jump a commitment (needs the double jump), with a wide cloud to catch your breath
    horizon:    [[210, -30, 150], [240, 50, 130], [250, -70, 150], [250, 20, 130], [240, -90, 150], [220, 0, 520], [250, 60, 130], [260, -40, 120], [250, 70, 130], [250, -80, 120], [240, 30, 130], [230, -50, 130], [230, 0, 700]],
    // Waterfall Descent: big drops down a cascade of ledges, a rushing flat in the middle, then back up the far wall
    bighorizon: [[170, 90, 260], [200, 130, 200], [190, 120, 200], [200, 110, 340], [200, -20, 440], [210, 120, 160], [200, 100, 200], [210, -90, 200], [200, -120, 180], [210, -120, 180], [200, -110, 200], [200, -60, 700]],
    // Magma Dash: tiny stepping stones over the lava, one long cooled bridge, a final leap
    lava:       [[180, 0, 140], [200, -40, 120], [210, 40, 120], [200, -60, 120], [210, 30, 120], [200, 0, 560], [220, -70, 120], [230, 80, 110], [230, -60, 110], [230, 50, 110], [230, -90, 120], [240, -20, 140], [250, 0, 700]],
    // Volcano Ascent: a steep zig-zag climb around the crater, with a few wide ledges to rest on, and a summit
    biglava:    [[170, -100, 220], [190, -120, 160], [180, 70, 160], [200, -130, 160], [190, -120, 240], [190, 60, 140], [210, -120, 140], [190, -120, 180], [190, -110, 360], [210, 70, 140], [220, -110, 140], [200, -110, 160], [190, -90, 700]],
    // Sunny Hill: gentle grassy hops; the ten big lift platforms (white circle) are added by the generator below
    sunny:      [[170, 0, 240], [190, -50, 220], [190, 50, 220], [210, -60, 200], [180, 0, 460], [200, 40, 200], [0, 0, 0]],
};
export const TRACK_NAMES = { sunny: 'Sunny Hill Run', frontier: 'Neon Sprint', big: 'Skyline Climb', horizon: 'Cloud Hop', bighorizon: 'Waterfall Descent', lava: 'Magma Dash', biglava: 'Volcano Ascent' };
// ---- the full course is three acts (about 3x the old length): the hand-made chain, its mirror with hazards, then a long flat run with big platforms, spinners and shots
const hash = (str) => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const themeOf = (m) => m === 'sunny' ? 'sunny' : m === 'horizon' || m === 'bighorizon' ? 'horizon' : m === 'lava' || m === 'biglava' ? 'lava' : 'frontier';
export function raceTrack(map) {
    const base = CH[map] || CH.big, th = themeOf(map), R = rng(hash(map));
    const hops = [];                                              // {gap, rise, w, dyn?, rest?, plus?, cloud?, fin?}
    const SC = 0.6, sc = (v) => Math.round(v * SC);              // every course is 0.6x of the old size
    let plain = 0;
    const add = (gap, rise, w, o) => {
        hops.push(Object.assign({ gap, rise, w }, o));
        if (!o || !(o.dyn || o.plus || o.rest || o.cloud || o.fin)) { if (++plain % 3 === 0) hops.push({ gap: sc(230) + Math.round(R() * 40), rise: 0, w: sc(900) + Math.round(R() * 160), rest: 1, stage: 1 }); }      // a small-stage platform after every 3 platforms
    };
    const trap = th === 'sunny' ? null : th === 'frontier' ? 'star' : th === 'lava' ? 'fall' : null;
    // act 1: the hand-made chain of the map (scaled), then the first plus gap
    base.slice(0, map === 'sunny' ? -1 : 6).forEach(([g, r, w]) => add(sc(g), sc(r), sc(w)));
    if (map === 'sunny') {                                         // six lift platforms in a random order, some carrying you a long way, some a short way; a lift can only go down once you have climbed enough
        const trs = [1440, 2160, 2880, 3600], ups = [], downs = [];
        for (let k = 0; k < 3; k++) { ups.push(trs[Math.floor(R() * 4)]); downs.push(trs[Math.floor(R() * 4)]); }
        let height = 0; const seq = [];
        while (ups.length || downs.length) {
            const canDown = downs.length && height >= downs[0], canUp = ups.length;
            const up = canUp && (!canDown || R() < 0.5);
            if (!up && !canDown) { const t = downs.shift(); ups.push(t); continue; }       // (never happens: kept for safety)
            const tr = up ? ups.shift() : downs.shift(); height += up ? tr : -tr; seq.push([up, tr]);
        }
        seq.forEach(([up, TR], k) => {
            add(sc(200), sc(k % 3 === 0 ? -40 : 30), sc(240)); if (k % 2 === 0) add(sc(210), sc(-30), sc(220)); add(sc(220), 0, sc(700), { rest: 1, stage: 1 });
            add(sc(420), 0, BOX_W, { dyn: up ? 'liftU' : 'liftD', lift: 1, tr: TR });          // the lift sits next to the platform AHEAD; the wide gap before it holds the big spiked hill (with a doorway at platform height)
            add(sc(230), up ? -TR : TR, sc(520), { rest: 1 });
        });
    }
    // the creative middle: three-platform figures, picked at random for every course, each ending on a stage
    const FIG = {
        stairsUp: [[140, -70, 150], [150, -70, 150], [150, -70, 170]], stairsDown: [[140, 60, 160], [150, 70, 150], [150, 60, 170]],
        zig: [[150, -60, 140], [170, 80, 120], [150, -60, 140]], tiny: [[125, -20, 90], [135, 35, 90], [135, -35, 90]],
        longhop: [[190, 0, 260], [170, -40, 110], [200, 30, 260]], tower: [[130, -85, 110], [130, -85, 110], [130, 90, 120]],
        pits: [[160, 0, 300], [175, 0, 90], [175, 0, 300]], wave: [[150, -50, 140], [150, 0, 140], [150, 50, 140]],
        steps4: [[140, -95, 140], [140, -95, 140], [140, -95, 150], [150, -95, 160]], canyon: [[200, 120, 200], [210, -120, 200], [210, 120, 200]],
        needles: [[150, -25, 70], [160, 30, 70], [160, -30, 70], [170, 25, 70]], stilts: [[170, 0, 120], [190, -130, 100], [190, 130, 100]],
        leapfrog: [[260, -20, 200], [150, 40, 90], [260, -20, 200]], spiral: [[150, -80, 150], [150, 10, 150], [150, -80, 150], [150, 10, 150]],
        slide: [[130, 70, 150], [130, 70, 150], [130, 70, 150], [150, 0, 260]], islets: [[220, 20, 110], [230, -40, 110], [230, 30, 110]],
    };
    const POOL = { frontier: ['stairsUp', 'zig', 'tiny', 'longhop', 'needles', 'leapfrog', 'steps4', 'stilts'], horizon: ['tiny', 'wave', 'islets', 'needles', 'spiral', 'zig', 'leapfrog'],
        lava: ['pits', 'tiny', 'canyon', 'stilts', 'islets', 'zig', 'needles'], sunny: ['wave', 'longhop', 'stairsUp', 'stairsDown', 'zig', 'pits', 'slide'] };
    const POOLM = { big: ['stairsUp', 'steps4', 'tower', 'spiral', 'zig', 'stilts', 'canyon'], bighorizon: ['canyon', 'slide', 'stairsDown', 'stilts', 'wave', 'steps4', 'islets'], biglava: ['steps4', 'spiral', 'stilts', 'canyon', 'zig', 'tower', 'pits'] };
    const names = (POOLM[map] || POOL[th] || Object.keys(FIG)).slice(); if (names.length < 6) Object.keys(FIG).forEach(k => { if (!names.includes(k)) names.push(k); });
    const fig = (name) => FIG[name].forEach(([g, r, w], i) => add(g + Math.round((R() - 0.5) * 30), r + Math.round((R() - 0.5) * 24), w + Math.round((R() - 0.5) * 30), (i === 1 && trap && R() < 0.4) ? { dyn: trap } : (i === 2 && (hash(name + g + r) % 4 === 0)) ? { dyn: 'fall' } : null));      // some figures end on a CRUMBLING platform (every theme): it drops away a moment after you land and comes back later
    const plusGap = () => add(sc(2200), 0, sc(560), { plus: 1 });       // the plus signs and their gaps are twice as big
    const bigGap = () => {
        if (th === 'horizon') { add(sc(640), sc(260), sc(440), { cloud: 1 }); add(sc(230), -sc(260), sc(440)); return; }
        add(sc(170), -12, sc(160), { dyn: trap }); add(sc(170), 18, sc(160), { dyn: trap }); add(sc(170), -12, sc(160), { dyn: trap }); add(sc(200), 6, sc(380));
    };
    // set pieces between the figures: every course gets its own mix, in its own order
    const bridge = () => add(sc(240), 0, sc(1500 + Math.round(R() * 500)), { rest: 1 });
    const dropShaft = () => { add(sc(200), sc(300), sc(220)); add(sc(210), sc(300), sc(200)); add(sc(210), sc(300), sc(220)); add(sc(220), -sc(300), sc(200)); add(sc(220), -sc(300), sc(200)); add(sc(220), -sc(300), sc(260)); };
    const skyline = () => { add(sc(210), -sc(130), sc(200)); add(sc(220), -sc(130), sc(180)); add(sc(220), -sc(130), sc(180)); add(sc(230), sc(130), sc(200)); add(sc(230), sc(130), sc(200)); add(sc(230), sc(130), sc(240)); };
    const zipGap = () => { add(sc(200), 0, sc(480), { rest: 1, zipA: 1 }); add(sc(2500), Math.round((R() - 0.5) * 60), sc(950), { rest: 1, zipB: 1 }); };      // a gap far too wide to jump: ride the zip line across it
    const shaftPc = () => { add(sc(220), 0, sc(930), { rest: 1, shA: 1 }); add(0, -760, sc(900), { rest: 1, shB: 1 }); };      // a wall-hop tunnel: run in under the left wall, climb the shaft, step out onto the high ledge
    const pillarPc = () => { add(sc(220), 0, sc(500), { rest: 1, pA: 1 }); add(1540, 0, sc(800), { rest: 1, pB: 1 }); };       // a pit too wide to jump, with four spike-topped pillars in it: wall-jump between them
    const grapGap = () => add(sc(1150), 0, sc(700), { rest: 1, gpAfter: 1 });                     // a pit with a grapple ball hanging over its middle (nothing else is placed near it)
    const PIECES = [zipGap, plusGap, bigGap, bridge, th === 'frontier' || th === 'lava' ? dropShaft : skyline, th === 'sunny' ? skyline : bigGap];
    const nFig = 3, order = []; for (let i = 0; i < nFig; i++) order.push(names.splice(Math.floor(R() * names.length), 1)[0]);
    const pieces = PIECES.slice(); for (let i = pieces.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pieces[i], pieces[j]] = [pieces[j], pieces[i]]; }
    if (!pieces.slice(0, nFig).includes(plusGap)) pieces[0] = plusGap;
    if (!pieces.slice(0, nFig).includes(zipGap)) { const k = pieces.slice(0, nFig).findIndex(f => f !== plusGap); pieces[k] = zipGap; }       // every course has a zip line gap
    order.forEach((n, i) => { fig(n); pieces[i](); });
    fig(names.length ? names.splice(Math.floor(R() * names.length), 1)[0] : "zig"); grapGap();                               // each feature sits in its own stretch: figures between them
    fig(names.length ? names.splice(Math.floor(R() * names.length), 1)[0] : "zig");
    if (hash(map + 'wall') % 2) pillarPc(); else shaftPc();      // every race has one of the two wall pieces (the tunnel or the pillar pit), by map
    if (map.startsWith('big')) { if (hash(map + 'wall') % 2) shaftPc(); else pillarPc(); }       // the big maps have both
    fig(names.length ? names.splice(Math.floor(R() * names.length), 1)[0] : "zig"); grapGap();
    fig(names.length ? names.splice(Math.floor(R() * names.length), 1)[0] : "zig");
    add(sc(2200), 0, sc(700), { plus: 1 });
    add(sc(230), 0, sc(1500), { rest: 1, fin: 1 });
    let x = START.x + START.w, y = START.y;
    const platforms = [], obs = { spin: [], plus: [], shot: [], cloud: [], spike: [], box: [], wind: [], wall: [], pspike: [], boost: [], shroom: [], zip: [], wl: [], shaft: [], pil: [] }, BOXW = BOX_W, boxEl = (h) => !(h.dyn || h.plus || h.rest || h.cloud || h.fin); let boxN = 0, nodes = [{ l: START.x, r: START.x + START.w, y: START.y }];
    let prev = { l: START.x, r: START.x + START.w, y: START.y }, nrm = 0;
    hops.forEach((h, i) => {
        if (h.plus) {                                              // a big plus sign in the middle of the gap: its horizontal arm is a platform for part of every quarter turn
            const r = Math.round(900 * 0.6), cx = prev.r + h.gap / 2, o = { by: prev.y, r, sp: (R() < 0.5 ? -1 : 1) * 0.0085, ph: R() * 1.5 };
            const pp = { x: cx - r, y: prev.y, w: r * 2, plus: o }; o.p = pp; nodes.push({ l: pp.x, r: pp.x + pp.w, y: prev.y, dyn: 2 }); obs.plus.push(o);
        }
        const elig = !(h.dyn || h.plus || h.cloud || h.fin || h.zipA || h.zipB || h.shA || h.shB || h.pA || h.pB);             // platforms that can be a checkpoint
        const isCp = elig && (nrm + 1) % 10 === 0;
        if (isCp) { if (h.w < BOXW) h.w = BOXW; h.box = 1; }      // ONLY checkpoint platforms carry a solid glass cube (besides the elevators); on a wide platform it stands at the far end
        x += h.gap; y += h.rise;
        const p = { x, y, w: h.w }; if (h.box) p.box = 1; if (h.cloud || h.fin || h.rest || h.plus) p.nospk = 1; if (h.rest) p.rest = 1; if (h.zipA) p.zipA = 1; if (h.zipB) p.zipB = 1; if (h.shA) p.shA = 1; if (h.shB) p.shB = 1; if (h.pA) p.pA = 1; if (h.pB) p.pB = 1; if (h.fin) p.fin = 1; if (h.plus) p.plusAfter = 1; if (h.gpAfter) p.gpAfter = 1; if (h.dyn) { p.dyn = h.dyn; p.by = y; if (h.tr) p.tr = h.tr; }
        const n = { l: x, r: x + h.w, y, dyn: h.dyn || 0 };
        platforms.push(p); nodes.push(n); n.p = p; if (elig) { nrm++; if (h.box) n.cp = 1; }  // a checkpoint on every 10th ordinary platform (trap / plus platforms are skipped, the next normal one takes it)
        if (h.cloud) obs.cloud.push({ x0: prev.r - 10, x1: x + 10, y0: Math.min(prev.y, y) - 340, y1: y + 30 });
        x += h.w; prev = n;
    });
    if (map === 'sunny') {                                     // BIG spiked hills in the gap before every lift: green rounded columns with spikes standing on their surface; a doorway at platform height lets you cross to the lift, but you can't climb the gap
        for (let i = 1; i < platforms.length - 1; i++) {
            const p = platforms[i], pv = platforms[i - 1], nx = platforms[i + 1]; if ((p.dyn !== 'liftU' && p.dyn !== 'liftD') || pv.dyn || nx.dyn) continue;
            { const TRv = p.tr || LIFT_TRAVEL, upL = p.dyn === 'liftU', topY = p.by - (upL ? TRv : 0) - BOX_W + 6, botY = p.by + (upL ? 0 : TRv) + 70;       // plain grassy walls above and below every elevator, up to the boundaries, so nobody can fly past it
              obs.wall.push({ x0: p.x - 6, x1: p.x + p.w + 6, a: Math.min(...nodes.map(n => n.y)) - 3000, b: topY, side: 'up' }, { x0: p.x - 6, x1: p.x + p.w + 6, a: botY, b: Math.max(...nodes.map(n => n.y)) + 1500, side: 'lo' }); }
            const y0 = p.by, up = p.dyn === 'liftU', lo = Math.max(...nodes.map(n => n.y)) + 1500, hi = Math.min(...nodes.map(n => n.y)) - 3000, lx1 = p.x + p.w;
            if (up) {                                                // AFTER an up lift: a spiked hill in the gap between the lift and the platform ahead, standing from the boundary up to just below the platform
                const ax0 = lx1 + 10, ax1 = nx.x - 10; if (ax1 - ax0 >= 40) obs.spike.push({ dir: 1, x0: ax0, x1: ax1, a: nx.y + 100, b: lo });
            } else {                                                 // BEFORE a down lift: an upside-down hill hanging from the top boundary down to the doorway, and a big one below the doorway
                const x0 = pv.x + pv.w + 56, x1 = p.x - 4; if (x1 - x0 < 40) continue;
                obs.spike.push({ dir: -1, x0, x1, a: nx.y - 400, b: y0 + 80 }, { dir: -1, x0, x1, a: y0 - 640, b: hi });
                obs.wind.push({ x0: x0 - 700, x1: lx1 + 700, y0: y0 - 2600, y1: y0 - 750, ax: -0.94, ay: 0.34 });      // a strong headwind up there (3x a gale, a wide zone) so nobody flies over the descent
            }
            {   // the OTHER side of every elevator gets a pair of hills as well, with a doorway at platform height where you step in (up lifts) or out (down lifts)
                const gx0 = up ? pv.x + pv.w + 56 : lx1 + 10, gx1 = up ? p.x - 4 : nx.x - 10, door = up ? y0 : nx.y;
                if (gx1 - gx0 >= 40) obs.spike.push({ dir: -1, x0: gx0, x1: gx1, a: door - 640, b: hi }, { dir: 1, x0: gx0, x1: gx1, a: door + 100, b: lo });
            }
        }
    }
    if (map === 'sunny') {                                       // the hills beside the elevators are plain climbable WALLS now (no spikes): you can wall-jump back up if you get knocked off
        for (const s of obs.spike) obs.wl.push({ x0: s.x0, x1: s.x1, y0: Math.min(s.a, s.b), y1: Math.max(s.a, s.b) });
        obs.spike.length = 0;
    }
    for (const s of obs.spike) {                                  // each hill: always spiky around the tip, then bands of bare grass (distance from the tip) between the spiky stretches
        let d = 460, k = Math.abs(Math.round(s.x0 * 0.37 + s.a * 0.11)); s.safe = [];
        while (d < 9000) { k = (k * 73 + 41) % 997; const sl = 280 + k % 260, sp = 420 + (k * 7) % 420; s.safe.push([d, d + sl]); d += sl + sp; }
    }
    {   // deadly strips: some wide platforms on EVERY map carry a short row of spikes that kill on touch; there is always bare floor on both sides of it
        let cnt = 0;
        platforms.forEach((p, i) => {
            if (i < 3 || i >= platforms.length - 2 || p.dyn || p.box || p.nospk || p.w < 150) return;
            if (map === 'sunny' && ((platforms[i - 1] && platforms[i - 1].dyn) || (platforms[i + 1] && platforms[i + 1].dyn))) return;
            if (++cnt % 2 !== 1) return;
            const x0 = Math.round(p.x + p.w * 0.36), sw = Math.round(Math.min(60, p.w * 0.28)), nd = nodes.find(q => q.p === p); obs.pspike.push({ x0, x1: x0 + sw, y: p.y }); if (nd) nd.sx = p.x + p.w * 0.12;
        });
    }
    {   // helpers: boost pads and bounce mushrooms on the long rest platforms, zip lines over a few runs of platforms
        const sunnyGate = (i) => map === 'sunny' && ((platforms[i - 1] && platforms[i - 1].dyn) || (platforms[i + 1] && platforms[i + 1].dyn));
        let bn = 0, mn = 0;
        platforms.forEach((p, i) => {
            if (i < 3 || i >= platforms.length - 1 || p.dyn || p.box || !p.rest || p.fin || p.zipA || p.zipB || p.shA || p.shB || p.pA || p.pB || p.w < 500 || sunnyGate(i)) return;
            if (obs.pspike.some(q => q.x0 >= p.x && q.x1 <= p.x + p.w)) return;
            if (++bn % 2 === 1) obs.boost.push({ x0: Math.round(p.x + p.w * 0.22), x1: Math.round(p.x + p.w * 0.22) + 110, y: p.y });
            else if (++mn % 2 === 1) obs.shroom.push({ x0: Math.round(p.x + p.w - 150), x1: Math.round(p.x + p.w - 150) + 64, y: p.y });
        });
        platforms.forEach((p, i) => { if (p.zipA && platforms[i + 1] && platforms[i + 1].zipB) { const a = p, b = platforms[i + 1]; obs.zip.push({ x0: a.x + a.w - 30, y0: a.y - 250, x1: b.x + 50, y1: b.y - 250 }); } });
    }
    platforms.forEach((a, i) => {                                 // the wall pieces
        const b = platforms[i + 1]; if (!b) return; const ar = a.x + a.w;
        if (a.shA && b.shB) {
            const ya = a.y, yb = b.y, lx1 = a.x + 300, rx0 = ar - 60;
            obs.wl.push({ x0: a.x + 240, x1: lx1, y0: yb + 30, y1: ya - 84 }, { x0: rx0, x1: ar, y0: yb - 60, y1: ya });
            obs.shaft.push({ x0: a.x, x1: ar, ay: ya, by: yb, lx1, rx0, rx1: ar, topR: yb - 60 });
        }
        if (a.pA && b.pB) {
            const xs = [0, 1, 2, 3].map(k => ar + 220 + k * 340);
            for (const x0 of xs) obs.wl.push({ x0, x1: x0 + 80, y0: a.y - 200, y1: a.y + 1600, spike: 1 });
            obs.pil.push({ x0: a.x, ax1: ar, bx0: b.x, ay: a.y, xs, top: a.y - 200 });
        }
    });
    for (const p of platforms) if (p.box) { p.fixed = true; obs.box.push({ x: p.x + p.w - BOXW, w: BOXW, top: p.y - BOXW, y: p.y, open: -1 }); }      // open side faces the start line
    if (map === 'sunny') for (const p of platforms) if (p.dyn === 'liftU' || p.dyn === 'liftD') obs.box.push({ p, w: p.w, open: 1 });      // the lift is a glass box: closed on the gap side, top, front and back; the doorway faces the platform ahead
    const last = platforms[platforms.length - 1];
    for (const b of obs.box) if (!b.p) platforms.push({ x: b.x, y: b.top, w: b.w, roof: 1, fixed: true });      // the roof of a solid cube is a one-way platform: jump up through it from inside, then walk on
    obs.shot.forEach((o, i) => { o.id = i; });
    return {
        stage: { x: START.x, y: START.y, width: START.w, height: 225 },
        platforms, nodes, finishX: last.x + last.w * 0.5, finishY: last.y, obs, theme: th,
        killY: Math.max(...nodes.map(n => n.y)) + 800, name: TRACK_NAMES[map] || 'Race',
    };
}
/** obstacle motion is a pure function of the race clock, so the host, the guests and the replay all see the same thing */
export const spinAngle = (o, t) => o.ph + o.sp * t;
export const shotPos = (o, k, t) => { const span = o.x1 - o.x0, pos = (t * o.sp + o.off + k * span / o.n) % span; return o.dir > 0 ? o.x0 + pos : o.x1 - pos; };

/** a plus-sign platform is solid while one of its arms is within 30 degrees of level, and gone while it turns through the diagonal */
export const plusSolid = (o, t) => true; const _plusSolidOld = (o, t) => { const m = (((spinAngle(o, t) % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2)); return Math.min(m, Math.PI / 2 - m) < 0.52; };

/** Sunny Hill gale: a gust for 1 s, then nothing until the next one. One gust every 3 s. A pure function of the race clock. */
export const GALE = { w: 1400, h: 900, accel: 0.8, on: 60, period: 180 };
export function galeOf(slot, t) {
    if (t < 180) return null; const k = Math.floor(t / GALE.period), age = t % GALE.period; if (age >= GALE.on) return null;
    const r = rng(hash('g' + k + ':' + slot)), a = r() * Math.PI * 2;
    return { k, age, ox: (r() - 0.5) * 360, oy: (r() - 0.5) * 220, ax: Math.cos(a), ay: Math.sin(a), ang: a };
}

/** race debris: a volley every 5 s, announced 1.5 s ahead. Everything is a pure function of the race clock so guests show the warning too */
export const DEBRIS = { first: 180, period: 360, warn: 90, count: 48 };      // first volley 3 s into the race; period = pause (8 s) after the last projectile is gone
export const debrisWarn = (t, next) => next != null && next >= 0 && next - t <= DEBRIS.warn && next - t > -1;

// Guided tutorial: plays in a real training match. Each step watches the game state and advances
// by itself when you do what it asks. Backspace = previous step, Enter = skip, Esc = leave.
import { S, p1, orbs, startMatchSequence, fighters, whirlpools } from './gameCore.js';
import { keyLabel } from './controls.js';
import { touchMode } from './layout.js';
import { items, spawnItem } from './gameCore.js';
import { charOf, brief } from './characters.js';

const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const K = (a) => `<kbd>${esc(keyLabel(a))}</kbd>`;

const KIND = { JAB: 'neutral', UP: 'up', DOWN: 'down', SIDE_LEFT: 'side', SIDE_RIGHT: 'side' };

/** each step: title, text(), init() -> fresh per-visit state, check(st) -> true when done, progress(st) -> optional "2 / 4" */
const ALL = [
    {
        title: 'Walk',
        text: (m) => m ? `Touch the <b>left half</b> of the screen and drag left and right: a joystick appears under your thumb.` : `Walk left and right with ${K('left')} and ${K('right')}.`,
        init: () => ({ d: 0, x: p1.x }),
        check(st) { st.d += Math.abs(p1.x - st.x); st.x = p1.x; return st.d > 400; },
        progress: (st) => `${Math.min(100, Math.round(st.d / 4))}%`,
    },
    {
        title: 'Double jump',
        text: (m) => `${m ? 'Tap <b>Jump</b>' : 'Press ' + K('jump')} twice in a row. You have ${charOf(p1.char).jumps} jumps in the air (it depends on your character), and the ground refills them.`,
        init: () => ({}),
        check: () => !p1.grounded && p1.jumpsLeft <= p1.maxJumps - 2,
    },
    {
        title: 'Grab a ledge',
        text: (m) => `Walk off the edge of the stage and drift toward it to hang on the ledge. ${m ? 'Tap <b>Jump</b>' : K('jump')} jumps off again. (One fighter per ledge, and 3 s is the most you can hang.)`,
        init: () => ({}),
        check: () => p1.isHanging,
    },
    {
        title: 'Hover walls',
        text: (m) => `Two small walls float over the stage. They are invisible and ghostly for 15 s, then solid (and visible) for 5 s, and so on (they are solid for you right now). Run into one in the air and ${m ? 'hold the joystick toward it and <b>up</b>' : 'hold ' + K('up') + ' toward it'} to <b>cling</b>, then ${m ? 'tap <b>Jump</b>' : 'press ' + K('jump')} to wall-jump off. After a wall-jump your steering is locked away from the wall for a moment.`,
        init: () => { S.wallClock = 900; return {}; },
        check: () => { if (S.wallClock > 1150) S.wallClock = 900; return !!(p1._clingOn || p1._wjT > 0); },
    },
    {
        title: 'Grapple',
        text: (m) => `The white balls beside the stage are <b>grapples</b>. Get inside the dotted ring and <b>hold ${m ? 'Jump' : K('jump')}</b> for 0.2 s to latch on and swing. Steer with ${m ? 'the joystick' : K('left') + ' / ' + K('right')} to pump. A bold <b>yellow dotted line</b> shows where you will be flung. (Not possible while stunned or in the middle of a move.)`,
        init: () => ({}),
        check: () => !!p1._gp,
    },
    {
        title: 'Swing off',
        text: (m) => `Let go of ${m ? 'Jump' : K('jump')} to <b>swing off</b>: you are flung 1.1x a slow swing's speed up to 4x a fast one (more when swinging sideways), with white wind rings. Melee while swinging cancels the grapple, flings you and keeps the glide. Air jumps and steering only slow you down a little, and holding ${m ? 'the neutral aim' : K('neutral')} cancels it. While swung (and for 0.5 s after) your melees do <b>3x damage and 4x knockback</b>.`,
        init: () => ({}),
        check: () => !!(p1._swing || p1._swingG > 0),
    },
    {
        title: 'Melee: all four aims',
        text: (m) => m ? `Use the aim grid: <b>tap the red centre</b> for the neutral melee, and <b>tap the side, up and down arrows</b> for those slashes.`
            : `Attack with ${K('attack')} while aiming <b>neutral</b> (small centre circle, or hold ${K('neutral')}: a neutral swing that launches up), <b>side</b>, <b>up</b> and <b>down</b>. The aim matrix at the bottom shows your aim.`,
        init: () => ({ got: new Set(), serial: p1.attackSerial }),
        check(st) {
            if (p1.attackSerial !== st.serial) {
                st.serial = p1.attackSerial;
                if (!(p1.activeMove && p1.activeMove.type === 'BLINK') && KIND[p1.attackKind]) st.got.add(KIND[p1.attackKind]);
            }
            return st.got.size >= 4;
        },
        progress: (st) => `${st.got.size} / 4 (${[...st.got].join(', ') || 'none yet'})`,
    },
    {
        title: 'Charge a melee',
        text: (m) => m ? `<b>Press and hold</b> a side, up or down arrow on the aim grid. You glow white while it charges (1.7 s) and glisten in your colour when full. Let go to swing for up to +30% damage and knockback.`
            : `<b>Press and hold</b> ${K('attack')} while aiming side, up or down (not neutral). You glow white while it charges (1.7 s) and glisten in your colour when full. Release for up to +30% damage and knockback.`,
        init: () => ({}),
        check: () => p1.meleeCharge >= 100,
        progress: () => `${Math.min(100, Math.round(p1.meleeCharge / 1.02))}%`,
    },
    {
        title: 'Grab (aimed)',
        text: (m) => m ? `Press the <b>Grab</b> button, <b>drag</b> toward where you want to grab and <b>release</b>. It snaps back to its spot. A grab only fires once it is aimed and released. It beats shield; nearly everything else beats it.`
            : `Aim with the mouse and press ${K('grab')} to grab toward your cursor. It beats shield; nearly everything else beats it. Walking can't bend the dash. A grab started in the air has no dash and is the weakest, most counterable move. Melee mid-dash for a rush: teleport + insane speed (Up = leap then slam).`,
        init: () => ({}),
        check: () => p1.isGrabDashing && !p1.suplexPending,
    },
    {
        title: 'Overdrive (sides and down)',
        text: (m) => `Start a grab dash (the first grab after touching the ground or a ledge has the dash; later air grabs don't). While the dash is going, <b>melee ${m ? 'with any aim' : 'with ' + K('attack')}</b> to trigger <b>Overdrive</b> (aim sideways, down or up): a white-then-dark impact frame, a short teleport, then a huge burst of speed. Left/right still steers you after the teleport. It carries the swung bonus (3x damage, 4x knockback) and you can't grab a ledge for 0.5 s after.`,
        init: () => ({}),
        check: () => p1.rushT > 0,
    },
    {
        title: 'Overdrive Up: leap and slam',
        text: (m) => `Do the same, but aim <b>up</b> for Overdrive Up: you backflip into a curved leap for 0.7 s (hold left/right: 1.5x walk speed), then dropkick straight down, speeding up and un-cancellable. You can only drift 0.3x sideways. The area hit only lands when you touch the floor, and knocks foes away from you.`,
        init: () => ({}),
        check: () => !!(p1._rush && p1._rush.ph === 'slam'),
    },
    {
        title: 'Pick up an item',
        text: (m) => `A ball drops in and falls with gravity. Walk to it and ${m ? '<b>aim a grab</b> at it' : 'grab it with ' + K('grab')}.`,
        init: () => { spawnItem('BALL'); const b = items[items.length - 1]; b.x = p1.x + (p1.facing || 1) * 260; return {}; },
        check: () => !!p1.heldItem,
    },
    {
        title: 'Throw it',
        text: (m) => `Now ${m ? 'drag and release the <b>Grab</b> button' : 'aim and press ' + K('grab')} to throw it. The ball does 10 damage, bounces back off whoever it hits and can be thrown twice.`,
        init: () => ({ had: !!p1.heldItem }),
        check: (st) => st.had && !p1.heldItem,
    },
    {
        title: 'Shield',
        text: (m) => `Hold ${m ? 'the <b>Shield</b> button' : K('shield')} to shield. It counters everything except a grab.`,
        init: () => ({}),
        check: () => p1.isShielding,
    },
    {
        title: 'Shield roll',
        text: (m) => `While shielding, ${m ? 'push the joystick <b>left or right</b>' : '<b>scroll the mouse wheel</b> (or press ' + K('roll') + ')'} to roll. 2 s cooldown, and it stops at the ledge.`,
        init: () => ({}),
        check: () => p1.isRolling,
    },
    {
        title: 'Neutral special',
        text: (m) => { const sp = brief(p1.char).N; return (m ? `<b>Hold the red centre</b> to charge <b>${esc(sp[0])}</b>. Drag it to aim, then release.` : `Hold ${K('special')} to charge <b>${esc(sp[0])}</b>, then release.`) + ' ' + sp[1]; },
        init: () => ({}),
        check: () => p1.specialKind === 'CORE',
    },
    {
        title: 'Full charge',
        text: (m) => { const sp = brief(p1.char).N; return `Keep holding ${m ? 'the red centre' : K('special')} until <b>${esc(sp[0])}</b> is fully charged, then release.`; },
        init: () => ({ seen: new WeakSet(orbs.filter(o => o.owner === p1)) }),
        check(st) {
            for (const o of orbs) {
                if (o.owner !== p1 || st.seen.has(o)) continue;
                st.seen.add(o);
                if (o.charge >= 1) return true;
            }
            return false;
        },
    },
    {
        title: 'Side special',
        text: (m) => { const sp = brief(p1.char).S; return `${m ? '<b>Drag the red centre onto the side arrow</b> and release' : 'Aim <b>side</b> and tap ' + K('special')}. <b>${esc(charOf(p1.char).name)}</b> — <b>${esc(sp[0])}</b>: ${sp[1]}`; },
        init: () => ({}),
        check: () => p1.cd.BLINK > 0 || !!p1.sx || !!(p1.activeMove && p1.activeMove.type === 'BLINK'),
    },
    {
        title: 'Up special',
        text: (m) => { const sp = brief(p1.char).U; return `${m ? '<b>Drag the red centre onto the up arrow</b>' : 'Aim <b>up</b> and tap ' + K('special')}. <b>${esc(charOf(p1.char).name)}</b> — <b>${esc(sp[0])}</b>: ${sp[1]}`; },
        init: () => ({}),
        check: () => p1.spiralT > 0 || !!p1.sx || p1.cd.SPIRAL > 0,
    },
    {
        title: 'Ground down special',
        text: (m) => { const sp = brief(p1.char).DG; return `Stand on the ground. ${m ? '<b>Drag the red centre onto the down arrow</b>' : 'Aim <b>down</b> and tap ' + K('special')}. <b>${esc(charOf(p1.char).name)}</b> — <b>${esc(sp[0])}</b>: ${sp[1]}`; },
        init: () => ({}),
        check: () => p1.suplexT > 0 || !!p1.sx || p1.cd.SUPLEX > 0,
    },
    {
        title: 'Air down special',
        text: (m) => { const sp = brief(p1.char).DA; return `Jump first. ${m ? '<b>Drag the red centre onto the down arrow</b>' : 'Aim <b>down</b> and tap ' + K('special')} in the air. <b>${esc(charOf(p1.char).name)}</b> — <b>${esc(sp[0])}</b>: ${sp[1]}`; },
        init: () => ({}),
        check: () => p1.diving || p1.cd.HEADBUTT > 0,
    },
    {
        title: 'Open settings',
        text: () => `Press ${K('settings')} to open Settings. You can change controls there. Press ${K('tutorial')} to return to the tutorial, or Done / Esc.`,
        init: () => ({ opened: false }),
        check: (st) => st.opened,
    },
    {
        title: 'Combat rules',
        text: () => `<b>Combo limit:</b> hits on the same foe inside 1.5 s stack. From hit 4 the knockback grows, from hit 5 stuns turn into knockback, and hit 6 is a finisher that breaks the combo. The counter at the right of the screen warns you.<br>
<b>Counters:</b> a shield or an active move beats most attacks (Volt's lose to everything). Bulwark's riposte also returns projectiles and breaks falling swords and rocks, but a DOWN move clashes with it and stuns both.<br>
<b>I-frames:</b> grab stuns and counter stuns give 1.4 s, a grabber is safe until 0.5 s after the grab, and carried foes (Bulwark's sword) are safe from the finishing burst until their stun ends.<br>
<b>Hits:</b> every melee hit freezes only the one hit for 0.2 s, melees never move you, from 200% damage knockback is 1.3x, and in a multi-hit move only the last hit stuns or launches.<br>
<b>Carrying:</b> some moves pick foes up (sword, whirlpool, roll). Hit the carrier or counter to break free. Press next when you've read this.`,
        init: () => ({ f: 0 }),
        check(st) { return ++st.f > 480; },
        progress: (st) => `${Math.min(100, Math.round(st.f / 4.8))}%`,
    }
];

// melee-variant helper: remembers which move variants (zv) / neutral swings you have used
const mv = (want, text, title, extra = {}) => ({
    title, only: extra.only,
    text,
    init: () => ({ serial: p1.attackSerial }),
    check(st) {
        if (p1.attackSerial !== st.serial) { st.serial = p1.attackSerial; if (p1.zv === want || (want === 'JAB' && p1.attackKind === 'JAB')) return true; }
        return false;
    },
});
const CHAR_STEPS = [
    mv('UG', (m) => `<b>Umbra's up melee</b> takes his top hat off and hurls it upward. ${m ? 'Tap the <b>up arrow</b>' : 'Aim <b>up</b> and press ' + K('attack')}. If it hits nothing he is wide open for 1 s (he takes 1.25x damage and 1.1x knockback), so use it with care.`, 'Umbra: the hat throw', { only: 'umbra' }),
    {
        only: 'umbra', title: 'Umbra: soak a projectile',
        text: (m) => `Swing any melee <b>into an incoming projectile</b> (a ball, a falling sword or rock, a stuck bomb) and Umbra soaks it up. A purple ball over your name shows you are holding one. The dummy keeps throwing a ball at you for this.`,
        init: () => ({ t: 0 }),
        check(st) {
            if (p1.storedR > 0) return true;
            const foe = fighters.find(f => f !== p1);
            if (foe && ++st.t % 110 === 1 && !orbs.some(o => o.owner === foe)) {
                const dir = Math.sign(p1.x - foe.x) || 1;
                orbs.push({ x: p1.x - dir * 330, y: p1.y - 20, vx: dir * 6, vy: 0, r: 22, charge: 0.4, owner: foe, life: 240, color: '#fb923c', id: 9e6 + st.t, d: 6, R: 40, bkb: 6, kbg: 0.6, bkb0: 6, grav: 0, curve: 0, wobble: 0, pull: 0, age: 0, kind: 0 });
            }
            return false;
        },
    },
    {
        only: 'umbra', title: 'Umbra: fire it back',
        text: (m) => `While you hold a soaked-up projectile, the <b>neutral melee</b> (${m ? 'tap the red centre' : K('neutral') + ' + ' + K('attack')}) lets it go again at its old speed. Soak one first if you let it go.`,
        init: () => ({ serial: p1.attackSerial, had: p1.storedR > 0 }),
        check(st) {
            if (p1.storedR > 0) st.had = true;
            if (p1.attackSerial !== st.serial) { st.serial = p1.attackSerial; if (st.had && p1.attackKind === 'JAB' && !p1.storedR) return true; }
            return false;
        },
    },
    mv('H', (m) => `<b>Volt's side melee</b> is a crackling yellow whip: three lashes (on the ground or in the air); a melee never moves you any more. Aim <b>side</b> the way you face and ${m ? 'tap the arrow' : 'press ' + K('attack')}.`, 'Volt: the whip', { only: 'volt' }),
    mv('T', (m) => `Run, then aim side the way you run: Volt cracks the whip ahead of him from where he stands, then staggers briefly.`, 'Volt: running whip', { only: 'volt' }),
    mv('K', (m) => `Aim side <b>against</b> the way you face: a reverse kick that arcs him toward the foe.`, 'Volt: reverse kick', { only: 'volt' }),
    mv('K', (m) => `Aim side <b>against</b> the way you face: Bulwark thrusts the great-sword straight out behind him. This is his only quick melee: his other melees are slow and heavy.`, 'Bulwark: back thrust', { only: 'bulwark' }),
    mv('K', () => `Aim side <b>against</b> the way you face: Ember <b>spins as a red tornado</b>, tilted 45 degrees, for 1 second and launches at 45 degrees.`, 'Ember: tornado spin kick', { only: 'ember' }),
    mv('UG', () => `On the ground, aim <b>up</b>: a small <b>flamethrower</b>, three licks of fire and a push.`, 'Ember: ground flamethrower', { only: 'ember' }),
    mv('UA', () => `Jump, then aim <b>up</b>: an <b>around-the-world fire kick</b> with cluster sparks.`, 'Ember: air fire kick', { only: 'ember' }),
    mv('DG', () => `On the ground, aim <b>down</b>: two pillars of cluster sparks rise on both sides of him (each as big as he is), smoke rises and foes are thrown up.`, 'Ember: floor sparks', { only: 'ember' }),
    mv('DA', () => `Jump, then aim <b>down</b>: a fiery <b>rock-kick spike</b>.`, 'Ember: spike kick', { only: 'ember' }),
    mv('H', (m) => `<b>Tide's side melee</b> is a thrust with his golden trident, on the ground or in the air. Aim <b>side</b> the way you face and ${m ? 'tap the arrow' : 'press ' + K('attack')}.`, 'Tide: trident thrust', { only: 'tide' }),
    mv('T', () => `Run, then aim side the way you run: the same thrust with a lunge (just the animation; nothing moves him).`, 'Tide: running thrust', { only: 'tide' }),
    mv('K', () => `Aim side <b>against</b> the way you face: Tide spins 180 degrees, slicing the trident out behind him.`, 'Tide: back slice', { only: 'tide' }),
    mv('UG', () => `Aim <b>up</b> (ground or air): a blue orb forms on the raised trident, pops and splashes upward.`, 'Tide: orb splash up', { only: 'tide' }),
    mv('DG', () => `On the ground, aim <b>down</b>: a breakdance with splashes all around him.`, 'Tide: breakdance', { only: 'tide' }),
    mv('DA', () => `Jump, then aim <b>down</b>: the trident points down, a blue orb forms, pops and splashes foes downward.`, 'Tide: orb splash down', { only: 'tide' }),
    mv('H', (m) => `<b>Luminent's side melee</b> is a lightsaber combo: an up slash first. ${m ? 'Tap the arrow' : 'Press ' + K('attack')}. It only continues if it <b>hits</b>: that freezes you and the foe for 0.5 s, and pressing again in that time throws the thrust, then the cross cut that knocks back.`, 'Luminent: saber combo', { only: 'luminent' }),
    mv('T', () => `Run, then aim side the way you run: a slide (animation only) that knocks foes up.`, 'Luminent: running slide', { only: 'luminent' }),
    mv('K', () => `Aim side <b>against</b> the way you face: a mini boomerang swing of the saber, out and back.`, 'Luminent: boomerang swing', { only: 'luminent' }),
    mv('UG', () => `Aim <b>up</b>: a spiral uppercut.`, 'Luminent: spiral uppercut', { only: 'luminent' }),
    mv('DG', () => `On the ground, aim <b>down</b>: a quick 360 spin that knocks foes away from you.`, 'Luminent: saber spin', { only: 'luminent' }),
    mv('DA', () => `Jump, then aim <b>down</b>: a downward kick wrapped in a glowing spiral.`, 'Luminent: spiral kick', { only: 'luminent' }),
    mv('H', () => `<b>Terra's side melee</b> is a haymaker with a rock in his fist, on the ground or in the air.`, 'Terra: rock haymaker', { only: 'terra' }),
    mv('T', () => `Run, then aim side the way you run: a body slam on the floor (animation only) that launches everyone near you.`, 'Terra: body slam', { only: 'terra' }),
    mv('K', () => `Aim side <b>against</b> the way you face: a spin with a much larger rock.`, 'Terra: rock spin', { only: 'terra' }),
    mv('UG', () => `Aim <b>up</b>: an uppercut.`, 'Terra: uppercut', { only: 'terra' }),
    mv('DG', () => `On the ground, aim <b>down</b>: a stomp with a shockwave both ways.`, 'Terra: stomp', { only: 'terra' }),
    mv('DA', () => `Jump, then aim <b>down</b>: he turns to the screen, holds a rock overhead, flips and slams it down onto the foe.`, 'Terra: rock slam', { only: 'terra' }),
    mv('H', () => `<b>The Driller's side melee</b> thrusts the drill straight out of his chest, hit after hit (ground and air), with wind swirling round it. Aim <b>side</b> the way you face. If his drill is big, the melee reaches further.`, 'Driller: spinning drill', { only: 'driller' }),
    mv('T', () => `Run, then aim side the way you run: repeated drill thrusts, hit after hit.`, 'Driller: drill thrusts', { only: 'driller' }),
    mv('K', () => `Aim side <b>against</b> the way you face: a kick flurry (no drill).`, 'Driller: back kicks', { only: 'driller' }),
    mv('UG', () => `On the ground, aim <b>up</b>: a drill uppercut that lands a few hits with pauses between.`, 'Driller: drill uppercut', { only: 'driller' }),
    mv('DG', () => `On the ground, aim <b>down</b>: he punches the drill into the floor and spins it, the wind knocks foes to the side.`, 'Driller: floor wind', { only: 'driller' }),
    mv('DA', () => `Jump, then aim <b>down</b>: the drill thrusts straight down.`, 'Driller: drill thrust', { only: 'driller' }),
    { only: 'driller', title: 'Driller: Evolve', text: () => `<b>The Driller's neutral melee is Evolve.</b> On the ground, <b>hold</b> it: he points the drill up and it grows by +0.5x every second (up to 8x) and turns greener. It stays big for about 4 seconds, and makes his melees and up/down air hitboxes bigger. Only holding grows it, tapping never stacks.`, init: () => ({}), check: () => !!(p1.sx && p1.sx.k === 'evolve') },
    { only: 'driller', title: 'Driller: side special', text: () => `<b>The Driller's side special</b> charges while you can still walk, then he pulls back and thrusts the drill forward: foes that it hits freeze, then fly in an arc to where he stopped. It also makes the drill big for 2 seconds; use it again while big for a plain side melee. While Evolved, it fires the drill as a projectile instead.`, init: () => ({}), check: () => !!(p1.sx && (p1.sx.k === 'dcharge' || p1.sx.k === 'dash')) },
    { only: 'driller', title: 'Driller: up special', text: () => `<b>The Driller's up special</b> drags foes up in an arc. They can jump out after 1.7 s (even with no jumps left) and break out by themselves after 3 s, with 2 s of invincibility.`, init: () => ({}), check: () => !!(p1.cd && p1.cd.SPIRAL > 0) },
    { only: 'driller', title: 'Driller: Drill Storm', text: () => `<b>The Driller's down special</b> (ground): Drill Storm. It counters every move, the drill grows out 2.5x and foes hit on the way out get stuck to the tip, then all of them are slammed to the floor and knocked up (1.2 s of invincibility after).`, init: () => ({}), check: () => !!(p1.sx && p1.sx.k === 'pound') },
    {
        title: 'Finisher meter',
        text: (m) => `Hitting foes <b>and</b> getting hit fills the <b>finisher meter</b> under the screen. At 100 it reads READY: use the <b>neutral melee</b> (${m ? 'tap the red centre' : K('neutral') + ' + ' + K('attack')}) to fire it. For this lesson the meter is already full. ${p1.char === 'ember' ? '<br><br>Ember: he flies to the top of the arena (steer the red crosshair until he gets there), zigzags with an orange streak that launches anyone it touches downward and freezes them in a thick zone, then teleports onto the crosshair for a huge hit.' : p1.char === 'driller' ? '<br><br>The Driller: you get one second to pick a direction, then he dashes with a drill that grows to four times his size. One touch is a knockout.' : '<br><br>Everyone else is paused while it plays, and you cannot use one in a race or while another is running.'} <i>In training the menu has a Fill finisher button.</i>`,
        init: () => { p1.fin = 100; return {}; },
        check: () => !!(S.fin && S.fin.f === p1),
    },
    mv('JAB', (m) => `Terra's <b>neutral melee</b> throws a rock. ${m ? 'Tap the red centre' : 'Hold ' + K('neutral') + ' and press ' + K('attack')}.`, 'Terra: rock throw', { only: 'terra' }),
    {
        only: 'tide', title: 'Tide: whirlpool ride',
        text: (m) => `Tide's <b>neutral melee</b> only works in his own whirlpool: make one with a special, stand in it and use the neutral melee to dive in and ride it.`,
        init: () => ({}),
        check: () => whirlpools.some(w => w.rider === p1),
    },
];
const SPECIAL_AT = ALL.findIndex(s => s.title === 'Neutral special');
ALL.splice(SPECIAL_AT, 0, ...CHAR_STEPS);
let STEPS = ALL;
const forChar = (c) => ALL.filter(s => !s.only || (Array.isArray(s.only) ? s.only.includes(c) : s.only === c));

export class Guide {
    constructor({ root, isBlocked }) {
        this.isBlocked = isBlocked || (() => false);
        this.active = false;
        this.i = 0;
        this.st = null;
        this.doneAt = 0;
        this.finished = false;
        this.root = root;

        this.el = document.createElement('div');
        this.el.className = 'lm-guide lm-hidden';
        this.el.innerHTML = `
            <div class="lm-g-top"><span class="lm-g-step"></span><span class="lm-g-bar"><i></i></span><button class="lm-g-x" data-g-exit aria-label="Exit tutorial">✕</button></div>
            <div class="lm-g-title"></div>
            <div class="lm-g-text"></div>
            <div class="lm-g-prog"></div>
            <div class="lm-g-nav"><button type="button" data-g-back>← Back</button><button type="button" data-g-skip>Skip →</button></div>
            <div class="lm-g-keys"><kbd>Backspace</kbd> back <span>·</span> <kbd>Enter</kbd> skip <span>·</span> <kbd>Esc</kbd> exit</div>`;
        root.appendChild(this.el);
        this.el.querySelector('[data-g-exit]').addEventListener('click', (e) => { e.stopPropagation(); this.stop(); });
        this.el.querySelector('[data-g-back]').addEventListener('click', (e) => { e.stopPropagation(); if (this.active) this.go(this.i - 1); });
        this.el.querySelector('[data-g-skip]').addEventListener('click', (e) => { e.stopPropagation(); if (!this.active) return; if (this.finished) this.stop(); else this.go(this.i + 1); });

        window.addEventListener('keydown', (e) => {
            if (!this.active || this.isBlocked()) return;
            if (e.code === 'Backspace') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) this.go(this.i - 1); }
            else if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) { if (this.finished) this.stop(); else this.go(this.i + 1); } }
            else if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); this.stop(); }
        }, true);
    }

    start(at = 0) {
        this.active = true;
        this.root.classList.add('tutorial-layout-active');
        this.finished = false;
        this.i = 0;
        this.st = null;
        this.doneAt = 0;
        this.el.classList.remove('lm-hidden');
        startMatchSequence('training');          // a real training match: you, plus a dummy to hit
        STEPS = forChar(p1.char);
        const n = Math.max(0, Math.min(STEPS.length - 1, at | 0));
        if (n > 0) this.go(n);
        else this.render();
    }
    stop() {
        this.active = false;
        this.root.classList.remove('tutorial-layout-active');
        this.el.classList.add('lm-hidden');
    }

    go(i) {
        if (i < 0) i = 0;
        this.doneAt = 0;
        if (i >= STEPS.length) { this.finished = true; this.i = STEPS.length; this.root.classList.remove('tutorial-layout-active'); }
        else { this.finished = false; this.i = i; }
        this.st = null;
        this.render();
    }

    render() {
        const bar = this.el.querySelector('.lm-g-bar i');
        const set = (sel, html) => { this.el.querySelector(sel).innerHTML = html; };
        if (this.finished) {
            set('.lm-g-step', 'DONE');
            bar.style.width = '100%';
            set('.lm-g-title', 'You know everything');
            set('.lm-g-text', `Keep practising on the dummy, or press Skip / Enter to close this. Reopen it any time with ${K('tutorial')}.`);
            set('.lm-g-prog', '');
            this.el.classList.remove('ok');
            return;
        }
        const s = STEPS[this.i];
        set('.lm-g-step', `STEP ${this.i + 1} / ${STEPS.length}`);
        bar.style.width = `${(this.i / STEPS.length) * 100}%`;
        set('.lm-g-title', esc(s.title));
        set('.lm-g-text', s.text(touchMode()));
        set('.lm-g-prog', '');
        this.el.classList.remove('ok');
    }

    markSettingsOpened() { if (this.active && this.i === STEPS.findIndex(x => x.title === 'Open settings')) { this.st = this.st || STEPS[this.i].init(); this.st.opened = true; } }

    /** called every frame by main.js */
    tick() {
        if (!this.active) return;
        const sig = (touchMode() ? 'touch' : 'keys') + '|' + ['left', 'right', 'jump', 'attack', 'neutral', 'grab', 'settings', 'tutorial'].map(a => { try { return keyLabel(a); } catch (e) { return ''; } }).join(',');
        if (sig !== this._sig) { const first = this._sig === undefined; this._sig = sig; if (!first && !this.doneAt) this.render(); }     // controls changed (rebinding, touch <-> keyboard): reword the step right away
        if (this.finished) return;
        if (S.gameState !== 'playing') return;      // countdown / menus: nothing to watch yet
        const s = STEPS[this.i];
        if (this.doneAt) {
            if (performance.now() - this.doneAt > 750) this.go(this.i + 1);
            return;
        }
        if (!this.st) this.st = s.init();
        if (this.i >= 10 && this.i < 16) { if (s.progress) this.el.querySelector('.lm-g-prog').textContent = s.progress(this.st); return; }
        if (s.check(this.st)) {
            this.doneAt = performance.now();
            this.el.classList.add('ok');
            this.el.querySelector('.lm-g-prog').textContent = '✓ Nice!';
        } else if (s.progress) {
            this.el.querySelector('.lm-g-prog').textContent = s.progress(this.st);
        }
    }
}

// the tutorial key labels are rebuilt when a step is rendered, so a rebinding shows up on the next step

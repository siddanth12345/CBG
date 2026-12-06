// All the story text lives here, separate from the engine, so it is easy to edit.
// Markup inside text:  {p}  short pause   {p700}  pause in ms   *word*  highlighted in the speaker's colour
//                      {shake}...{/shake}  trembling text       \n  new line (a box holds three lines)
// A "beat" = one text box on screen:  { sc: scene, cue: animation cue, who: speaker id, say: 'text', ch: character id }
// speakers: null = narrator, 'voice' = the arena's announcer (text only, never audio), or a character id.

export const ACCENT = { luminent: '#22d3ee', bulwark: '#60a5fa', zephyr: '#34d399', ember: '#fb923c', tide: '#38bdf8', volt: '#facc15', umbra: '#a78bfa', terra: '#a8a29e', voice: '#f472b6' };
export const WHO_NAME = { voice: 'THE VOICE', luminent: 'Luminent', bulwark: 'Bulwark', zephyr: 'Zephyr', ember: 'Ember', tide: 'Tide', volt: 'Volt', umbra: 'Umbra', terra: 'Terra' };

// ---------------------------------------------------------------- the Bearers
// element: what their shard is made of.  line: what they say when we meet them.  story: the long version (Story menu, character info).
export const BEARER = {
    luminent: {
        title: 'Bearer of Light', shard: 'LIGHT',
        intro: 'The shard of *LIGHT* fell on a quiet hill, and chose the first person who looked up.',
        line: 'Oh.{p} Hello.{p} Are you... the sky?',
        story: 'Luminent was nobody in particular: a lamp-keeper\'s child who climbed a hill every night to wave at a star. The star waved back, in the only way it knew how. The shard that landed in their hands did not give them a weapon; it gave them a *colour*, and a blade made of it. Luminent still tries to talk before fighting. It works about one time in ten, which is a better rate than anyone else has.',
        bond: 'Rival: *Umbra*. Light and shadow cannot stand in the same place, so they keep standing very close.',
        quirk: 'Waves at the crowd. Every match. The crowd waves back, which is the whole reason the crowd comes.'
    },
    bulwark: {
        title: 'Bearer of the Ward', shard: 'GUARD',
        intro: 'The shard of *GUARD* did not fall. It landed gently, the way a hand lands on a shoulder, beside a knight who had been standing watch for nine hundred years.',
        line: 'I will not hurry.{p} Nothing worth protecting ever did.',
        story: 'Bulwark guarded a gate long after the wall around it fell down. Nobody told him it was over, and he never asked. When the shard came, it only had to slot into a habit that already existed. Slow to walk, slower to fall: his tower shield has taken every hit the arena has thrown at it, and he keeps a polite tally.',
        bond: 'Spark: *Volt*. A shield meets a lightning bolt every match. Neither has ever won the argument.',
        quirk: 'Salutes the referee. There is no referee. He salutes the spot where one would stand.'
    },
    zephyr: {
        title: 'Bearer of the Gale', shard: 'WIND',
        intro: 'The shard of *WIND* never landed at all. It is still falling, and Zephyr is the one who caught up with it.',
        line: 'Race you!{p} ...Oh, you\'re still standing there.{p} Okay. Race you again.',
        story: 'Zephyr was the fastest courier in the Shardlands before the sky cracked, and the wind shard simply agreed with how she already lived. She fights with spins and kicks and never carries a weapon, because a weapon is something to put down, and she dislikes being slowed by a decision. She is very light: one clean hit sends her a very long way. She considers this a feature, because it means she gets to see more of the arena.',
        bond: 'Opposites: *Terra*. The fastest and the slowest have an ongoing bet about who gets there first. Terra always arrives. Eventually.',
        quirk: 'Keeps a scarf that is longer than it should be. Nobody has seen the end of it.'
    },
    ember: {
        title: 'Bearer of the Flame', shard: 'FIRE',
        intro: 'The shard of *FIRE* fell into a monastery, which was cold, and very quiet, and suddenly neither.',
        line: 'Anger is only warmth with nowhere to go.{p} I give it somewhere to go.',
        story: 'Ember was a monk who spent twenty years learning to be calm and discovered the shard was calm too: a slow, patient fire, the kind that keeps a house warm all winter. Then it was hit, and it was not calm any more. He fights bare-handed, and everything he lands keeps burning. He bows to every opponent, and means it, and burns them anyway.',
        bond: 'Rival: *Tide*. Fire and water have been negotiating since before the sky cracked. The talks are not going well.',
        quirk: 'Cannot be near a campfire without adjusting it. Cannot be near a stage with lava without apologising to it.'
    },
    tide: {
        title: 'Bearer of the Deep', shard: 'WATER',
        intro: 'The shard of *WATER* landed in the sea, and the sea sent it back wrapped around a trident.',
        line: 'I have all the time in the world.{p} So does the sea.{p} It is rude about it.',
        story: 'Tide has never been in a hurry in her life, which makes her the most dangerous patient person in the arena. She carries a golden trident like a great sword and fights from a distance, because the sea never rushes a shore either. Her water orbs pop and splash; her stare does not. She walks slowly and everyone mistakes that for being easy to catch.',
        bond: 'Rival: *Ember*. She is not trying to put him out. She is trying to find out how much of him there is.',
        quirk: 'Speaks to puddles. The puddles do not answer, which she finds restful.'
    },
    volt: {
        title: 'Bearer of the Storm', shard: 'LIGHTNING',
        intro: 'The shard of *LIGHTNING* hit the ground and a courier-runner somewhere in the middle of a sentence hit it right back.',
        line: 'Can\'t.{p200} Stop.{p200} Moving.',
        story: 'Volt cannot sit still, and the shard cannot either, so the two of them make an excellent bad decision every few seconds. A bare-fisted sprinter crackling with static, Volt closes distance like a thought and lands like a thunderclap. Most of the time he wins by being somewhere else, slightly sooner than anyone thought possible.',
        bond: 'Spark: *Bulwark*. Volt hits the shield. The shield does not move. Volt tries again at a different angle. This has been going on for years.',
        quirk: 'Static in his hair gives away his position. He has tried hats. The hats left.'
    },
    umbra: {
        title: 'Bearer of the Dusk', shard: 'SHADOW',
        intro: 'The shard of *SHADOW* fell where no light reached, so nobody can say exactly where, or exactly when.',
        line: 'Pick a card.{p} Any card.{p} It is the one I wanted you to pick.',
        story: 'Umbra wears a top hat, a cape, and an expression nobody has ever properly seen. The shadow shard likes tricks and Umbra likes an audience; between them they have never once let a fight go the way it was announced. Rainbow whips, thrown cards, a hat that swallows projectiles. He insists the rainbow is not a contradiction. The shadow, apparently, enjoys the colours.',
        bond: 'Rival: *Luminent*. Light and shadow. Umbra only ever steals one thing from Luminent: the last word.',
        quirk: 'Always has one more card than he should have. Nobody has counted the deck in public and lived to tell the number.'
    },
    terra: {
        title: 'Bearer of the Stone', shard: 'STONE',
        intro: 'The shard of *STONE* hit a mountain. The mountain stood up.',
        line: '...{p600}Hm.{p600} I was a mountain.{p400} I am still a mountain.{p400} Now with feet.',
        story: 'Terra is slow, and takes hits the way a cliff takes weather: personally, but without complaint. A rock golem with huge fists and stones in both hands, he hits like a landslide and has never been in a rush to prove it. It takes a lot to knock him back. Most opponents find out how much, one attempt at a time.',
        bond: 'Opposites: *Zephyr*. He lost the bet about who gets there first. He does not consider this over.',
        quirk: 'Moss grows on his shoulders on rainy stages. He is unreasonably proud of it.'
    }
};

// ---------------------------------------------------------------- the arena stages and race tracks
export const STAGE_LORE = {
    frontier: { name: 'Frontier', line: 'Where the arena first touched ground. Neon lines hum under the floor like a held breath.' },
    horizon: { name: 'Horizon', line: 'Clouds that learned to hold weight. Nobody has asked them how. It seems rude.' },
    lava: { name: 'Magma Forge', line: 'Ember says this was his workshop. The lava says it was here first. The lava is louder.' },
    sunny: { name: 'Sunny Hill', line: 'Warm because it remembers the first landing. The only stage that crowns a king.' },
};
export const TRACK_LORE = {
    'Sunny Hill Run': 'Zephyr measured this track, then complained it was too short. It is not short.',
    'Neon Sprint': 'The Frontier lights run on a timer. The timer is not on your side.',
    'Skyline Climb': 'Up. Then more up. The Voice recommends not looking at the part that is down.',
    'Cloud Hop': 'The clouds will hold you.{p} Mostly.',
    'Waterfall Descent': 'Tide built this one. The water always knows the way. You are not the water.',
    'Magma Dash': 'The floor is lava. Not as a game. As a floor.',
    'Volcano Ascent': 'Ember says it is a nice climb. Ember is on fire. Take this into account.'
};

// short lines shown one at a time on the menu
export const TIPS = [
    'The sky cracked eight ways. You are standing in the part where it landed.',
    'THE VOICE: "Please keep all limbs inside the arena. They will not stay inside the arena."',
    'Nobody dies here. They fall, and the sky puts them back. That is the only rule that has never broken.',
    'The walls breathe with the Luminary\'s heartbeat: fifteen seconds unseen, five seconds solid. Do not lean on what you cannot see.',
    'Grapples are light threads left over from the crack. They remember being sky.',
    'Overdrive: grab, dash, then attack mid-dash. The shard folds the world and you step through the light.',
    'The first name for this place was the Great Sundering Tournament. It tested poorly.',
    'Luminent waves at the crowd every match. The crowd waves back. That is why the crowd comes.',
    'Bulwark salutes the referee. There is no referee. He salutes where one would stand.',
    'Zephyr and Terra have a standing bet about who gets there first. Terra always arrives. Eventually.',
    'Umbra has one more card than he should. Nobody has counted in public.',
    'Light needs shadow to be seen. Umbra considers this a job offer.',
    'Volt has tried hats. The hats left.',
    'Tide talks to puddles. They do not answer, which she finds restful.',
    'Terra grows moss on rainy stages and has told the entire arena about it.',
    'Ember apologises to the lava on Magma Forge. The lava has not accepted.',
    'The Voice has a name. It is not telling you.',
];

// ---------------------------------------------------------------- the story (a beat list per chapter)
const B = (sc, cue, who, say, extra) => ({ sc, cue, who, say, ...(extra || {}) });

export const PROLOGUE = [
    B('void', 'dust', null, 'Before there was a ground,{p} there was a light.'),
    B('void', 'dust', null, 'Not a lamp.{p} Not a fire.\nA *star* that had decided to stay.'),
    B('star', 'calm', null, 'The old maps called it the *Luminary*.'),
    B('star', 'calm', null, 'It hung over a young world and hummed.{p700}\nEverything that moved, moved because of it.'),
    B('star', 'calm', null, 'Wind.{p} Flame.{p} Tide.{p} Thunder.{p} Shadow.{p} Stone.{p500}\nEven stubbornness.'),
    B('star', 'calm', null, 'The people looked up and were never afraid of the dark.\nThe dark was only the Luminary, resting.'),
    B('star', 'tremble', null, 'But a light that carries everything{p}\nbecomes heavy, in the end.'),
    B('star', 'tremble', null, 'One night the humming stopped.{p700}\nEvery candle in the world leaned toward the sky at once.'),
    B('star', 'crack', null, 'It did not explode.{p500}\nIt *cracked*.'),
    B('star', 'crack', null, 'A line.{p} Then a hundred.{p500}\nThen a sound like the sky clearing its throat.'),
    B('star', 'burst', null, 'Eight pieces.{p} Eight colours.{p}\nEight streaks across a very surprised night.'),
    B('fall', 'fall', null, 'Where they landed, the world remembered what it was made of.'),
    B('fall', 'land', null, 'And every piece went looking for a pair of hands.{p500}\nThey were not picky.{p} They were only *particular*.'),
    // the eight bearers: short version here, the long version lives in the Story menu
    ...['luminent', 'bulwark', 'zephyr', 'ember', 'tide', 'volt', 'umbra', 'terra'].flatMap((id) => [
        B('bearer', 'in', null, BEARER[id].intro, { ch: id }),
        B('bearer', 'talk', id, BEARER[id].line, { ch: id }),
    ]),
    B('pull', 'far', null, 'A shard cannot sit quietly near another shard.\nEach one remembers being whole, and each one wants the rest.'),
    B('pull', 'thread', null, 'When two bearers meet, the light between them *pulls*.\nStand too close and it throws you.'),
    B('pull', 'clash', null, 'The elders named it the Great Sundering Tournament.'),
    B('pull', 'clash', null, '...It tested poorly.'),
    B('pull', 'clash', null, 'The name that stuck was shorter.'),
    B('arena', 'rise', null, 'The Luminary had one last thing to give.{p}\nA place where all that pulling could go.'),
    B('arena', 'rise', null, 'An arena in the sky with no floor to speak of{p}\nand a very strict edge.'),
    B('arena', 'lights', null, 'No one dies here.{p500} They *fall*.{p}\nThe sky puts them back.{p500}\nIt is the only rule that has never been broken.'),
    B('arena', 'veil', null, 'On some stages the walls breathe with the Luminary\'s heartbeat:\nfifteen seconds unseen,{p} five seconds solid.'),
    B('arena', 'veil', 'voice', 'DO NOT LEAN ON WHAT YOU CANNOT SEE.'),
    B('arena', 'lights', 'voice', 'WELCOME, CHALLENGER.{p} THIS IS {shake}COOL BATTLE GAME{/shake}.'),
    B('arena', 'lights', 'voice', 'PLEASE KEEP ALL LIMBS INSIDE THE ARENA.{p700}\n(THEY WILL NOT STAY INSIDE THE ARENA.)'),
    B('overdrive', 'side', null, 'One more thing.{p} Shards can *overdrive*.'),
    B('overdrive', 'side', null, 'Grab.{p} Dash.{p} Then attack in the middle of the dash\nand the shard folds the world.{p500} You step through the light itself.'),
    B('overdrive', 'down', null, 'Sideways, a long clean step.{p}\nDownward, a hard drop.'),
    B('overdrive', 'up', null, 'Upward{p700} is a leap,{p} and then a landing like a falling star.'),
    B('overdrive', 'up', 'voice', 'THE VOICE WOULD LIKE TO REMIND YOU\nTHAT THE LANDING IS THE DANGEROUS PART.{p} FOR YOU.'),
    B('choose', 'ask', null, 'Eight shards.{p} One of them is already looking at you.'),
    { sc: 'choose', cue: 'ask', choose: true },
    B('title', 'in', 'voice', 'THEN LET US BEGIN.'),
];

// chapters for the Story menu: [id, title, subtitle, beats]
const bearerChapter = (id) => {
    const b = BEARER[id], n = WHO_NAME[id];
    return [
        B('bearer', 'in', null, b.intro, { ch: id }),
        B('bearer', 'talk', id, b.line, { ch: id }),
        B('bearer', 'story', null, b.story, { ch: id }),
        B('bearer', 'story', null, b.bond, { ch: id }),
        B('bearer', 'story', null, 'Habit: ' + b.quirk, { ch: id }),
        B('bearer', 'talk', 'voice', n.toUpperCase() + ', ' + b.title.toUpperCase() + '.{p} STEP INTO THE LIGHT.', { ch: id }),
    ];
};
const stagesChapter = () => [
    B('arena', 'lights', null, 'The arena has four faces, and each one is a place the pieces fell.'),
    ...['frontier', 'horizon', 'lava', 'sunny'].map((k) => B('arena', 'lights', null, '*' + STAGE_LORE[k].name + '*\n' + STAGE_LORE[k].line)),
    B('arena', 'veil', null, 'And if you would rather run than fight, every stage has a track:'),
    ...Object.entries(TRACK_LORE).map(([k, v]) => B('arena', 'lights', null, '*' + k + '*\n' + v)),
    B('arena', 'lights', 'voice', 'ALL STAGES COME WITH A BIG SIZE AND A SMALL SIZE.{p} THE BIG SIZE IS NOT FORGIVING.'),
];
const overdriveChapter = () => [
    B('overdrive', 'side', null, '*Overdrive*{p} is what a shard does when it has had enough of the ground.'),
    B('overdrive', 'side', null, 'Grab. Dash.{p} Then attack in the middle of the dash.{p500}\nFor the first few moments you cannot be touched.'),
    B('overdrive', 'side', null, '*Sides*:{p} one long step through the light, and a glide on what is left of it.'),
    B('overdrive', 'down', null, '*Down*:{p} the same step, aimed at the floor, and a landing that cracks it.'),
    B('overdrive', 'up', null, '*Up*:{p} a leap that takes most of a second, then a drop that takes about none.'),
    B('overdrive', 'up', null, 'After the slam you are crouched, and open, and a little embarrassed.{p}\nThen a backflip. Because it is polite to leave well.'),
    B('overdrive', 'side', 'voice', 'GRAPPLES ARE LIGHT THREADS LEFT FROM THE CRACK.{p}\nSWING FAST.{p} LET GO AT THE RIGHT MOMENT.{p} THEY REMEMBER BEING SKY.'),
];
const arenaChapter = () => PROLOGUE.filter((b) => b.sc === 'pull' || b.sc === 'arena');

export const CHAPTERS = [
    { id: 'prologue', title: 'Prologue', sub: 'The Luminary cracks', beats: () => PROLOGUE },
    ...['luminent', 'bulwark', 'zephyr', 'ember', 'tide', 'volt', 'umbra', 'terra'].map((id) => ({ id, title: WHO_NAME[id], sub: BEARER[id].title, beats: () => bearerChapter(id), color: ACCENT[id] })),
    { id: 'arena', title: 'The Arena', sub: 'Why they fight', beats: arenaChapter },
    { id: 'stages', title: 'The Stages', sub: 'Four places, seven tracks', beats: stagesChapter },
    { id: 'overdrive', title: 'Overdrive', sub: 'How a shard moves', beats: overdriveChapter },
];

// what the chosen shard says at the end of the prologue
export const CHOSEN = {
    luminent: 'Oh!{p} It\'s you.{p} I was hoping it would be you.',
    bulwark: 'Then I will stand beside you.{p} Slowly, and without fail.',
    zephyr: 'Yes!{p} Finally!{p} Okay, ready?{p} Go. {p}Go.{p} GO.',
    ember: 'Warm hands.{p} Good.{p} We will get along.',
    tide: 'The sea approves.{p} It does not say so.{p} It simply stays.',
    volt: 'Great.{p} Let\'s.{p200} Let\'s.{p200} LET\'S GO.',
    umbra: 'Ah.{p} A fine pick.{p} It was the one I wanted you to pick.',
    terra: '...{p600}Good.{p600} I will be here.{p} I am always here.',
};

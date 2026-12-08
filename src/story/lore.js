// All the story text lives here, separate from the engine, so it is easy to edit.
// Markup inside text:  {p}  short pause   {p700}  pause in ms   *word*  highlighted in the speaker's colour
//                      {shake}...{/shake}  trembling text       \n  new line (a box holds three lines)
// A "beat" = one text box on screen:  { sc: scene, cue: animation cue, who: speaker id, say: 'text', ch: character id }
// speakers: null = narrator, 'voice' = the arena's announcer (text only, never audio), or a character id.

export const ACCENT = { luminent: '#22d3ee', bulwark: '#60a5fa', zephyr: '#34d399', ember: '#fb923c', tide: '#38bdf8', volt: '#facc15', umbra: '#a78bfa', terra: '#a8a29e', voice: '#f472b6', driller: '#f59e0b' };
export const WHO_NAME = { voice: 'THE VOICE', luminent: 'Luminent', bulwark: 'Bulwark', zephyr: 'Zephyr', ember: 'Ember', tide: 'Tide', volt: 'Volt', umbra: 'Umbra', terra: 'Terra', driller: 'The Driller' };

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
        intro: 'The shard of *FIRE* landed on a furnace-keeper\'s kid in the middle of an argument. It joined in.',
        line: 'Hey.{p} HEY.{p} Look at me.{p}\nI am the hottest thing in this arena.{p} Literally.',
        story: 'Ember has never once been calm. He grew up shouting over a forge, and when the fire shard landed it found someone who was already burning: loud, proud, and furious at everything that is not winning. He fights bare-handed, and everything he lands keeps burning. He would rather melt than say thank you, so he says it by showing up early and yelling at anyone who is late. Underneath the shouting is a person who cannot stand to lose anyone, and has decided the fix is to be too loud to lose.',
        bond: 'Rival: *Tide*. He cannot stand how calm she is, and cannot stop looking at her to see if she cracks.',
        quirk: 'Argues with the lava on Magma Forge. The lava has never replied, which he takes as a win.'
    },
    tide: {
        title: 'Bearer of the Deep', shard: 'WATER',
        intro: 'The shard of *WATER* landed in the sea, and the sea sent it back wrapped around a trident.',
        line: 'I have all the time in the world.{p} So does the sea.{p} It is rude about it.',
        story: 'Tide has never been in a hurry in her life, which makes her the most dangerous patient person in the arena. She carries a golden trident like a great sword and fights from a distance, because the sea never rushes a shore either. Her water orbs pop and splash; her stare does not. She walks slowly and everyone mistakes that for being easy to catch.',
        bond: 'Rival: *Ember*. She is not trying to put him out. She is trying to find out how much of him is shouting and how much is something else.',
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
    lava: { name: 'Magma Forge', line: 'Ember says this was his forge. The lava was here first. Neither one will drop it.' },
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
    'The first name for this place was the Great Sundering Tournament. It tested poorly.',
    'Luminent waves at the crowd every match. The crowd waves back. That is why the crowd comes.',
    'Bulwark salutes the referee. There is no referee. He salutes where one would stand.',
    'Zephyr and Terra have a standing bet about who gets there first. Terra always arrives. Eventually.',
    'Umbra has one more card than he should. Nobody has counted in public.',
    'Light needs shadow to be seen. Umbra considers this a job offer.',
    'Volt has tried hats. The hats left.',
    'Tide talks to puddles. They do not answer, which she finds restful.',
    'Terra grows moss on rainy stages and has told the entire arena about it.',
    'Ember argues with the lava on Magma Forge. The lava has never replied, and he counts that as a win.',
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
    B('bearer', 'in', null, 'The eighth shard had a pair of hands waiting.{p} The ninth never fell.\n*Somebody went down to get it.*', { ch: 'driller' }),
    B('bearer', 'talk', 'driller', 'Everybody else got handed a piece.{p}\nI went and *dug*.', { ch: 'driller' }),
    B('pull', 'far', null, 'A shard cannot sit quietly near another shard.\nEach one remembers being whole, and each one wants the rest.'),
    B('pull', 'thread', null, 'When two bearers meet, the light between them *pulls*.\nStand too close and it throws you.'),
    B('pull', 'clash', null, 'The elders named it the Great Sundering Tournament.'),
    B('pull', 'clash', null, '...It tested poorly.'),
    B('pull', 'clash', null, 'The name that stuck was shorter.'),
    B('arena', 'rise', null, 'The Luminary had one last thing to give.{p}\nA place where all that pulling could go.'),
    B('arena', 'rise', null, 'An arena in the sky with no floor to speak of{p}\nand a very strict edge.'),
    B('arena', 'lights', null, 'No one dies here.{p500} They *fall*.{p}\nThe sky puts them back.{p500}\nIt is the only rule that has never been broken.'),
    B('arena', 'lights', 'voice', 'WELCOME, CHALLENGER.{p} THIS IS {shake}COOL BATTLE GAME{/shake}.'),
    B('arena', 'lights', 'voice', 'PLEASE KEEP ALL LIMBS INSIDE THE ARENA.{p700}\n(THEY WILL NOT STAY INSIDE THE ARENA.)'),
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
    ...Object.entries(TRACK_LORE).map(([k, v]) => B('arena', 'lights', null, '*' + k + '*\n' + v)),
    B('arena', 'lights', 'voice', 'ALL STAGES COME WITH A BIG SIZE AND A SMALL SIZE.{p} THE BIG SIZE IS NOT FORGIVING.'),
];
const arenaChapter = () => PROLOGUE.filter((b) => b.sc === 'pull' || b.sc === 'arena');

export const CHAPTERS = [
    { id: 'prologue', title: 'Prologue', sub: 'The Luminary cracks', beats: () => PROLOGUE },
    ...['luminent', 'bulwark', 'zephyr', 'ember', 'tide', 'volt', 'umbra', 'terra'].map((id) => ({ id, title: WHO_NAME[id], sub: BEARER[id].title, beats: () => bearerChapter(id), color: ACCENT[id] })),
    { id: 'arena', title: 'The Arena', sub: 'Why they fight', beats: arenaChapter },
    { id: 'stages', title: 'The Stages', sub: 'Four places, seven tracks', beats: stagesChapter },
];

// what the chosen shard says at the end of the prologue
export const CHOSEN = {
    luminent: 'Oh!{p} It\'s you.{p} I was hoping it would be you.',
    bulwark: 'Then I will stand beside you.{p} Slowly, and without fail.',
    zephyr: 'Yes!{p} Finally!{p} Okay, ready?{p} Go. {p}Go.{p} GO.',
    ember: 'Tch.{p} Fine.{p} Try to keep up.{p}\n...I mean it.{p} Keep up.',
    tide: 'The sea approves.{p} It does not say so.{p} It simply stays.',
    volt: 'Great.{p} Let\'s.{p200} Let\'s.{p200} LET\'S GO.',
    umbra: 'Ah.{p} A fine pick.{p} It was the one I wanted you to pick.',
    terra: '...{p600}Good.{p600} I will be here.{p} I am always here.',
};

// ---------------------------------------------------------------- the circle: how the eight fit together
// Eight bonds make a ring (luminent - bulwark - volt - zephyr - terra - tide - ember - umbra - back to luminent),
// plus four ropes across it. lines = what they say when a match starts. wa / wb = what is said when a (or b) wins.
export const BONDS = [
    { a: 'luminent', b: 'umbra', kind: 'Rivals',
      lore: 'Umbra was the first person to see the Luminary and decide it deserved a better show. Luminent was the first to look at the same star and just say hello. They met on a hill at night, arguing about which of them was seeing it properly. They have been arguing, politely, ever since.',
      pro: 'Luminent gets sharper. Umbra finally has someone who listens.', con: 'Umbra\'s tricks tie Luminent in knots, and Luminent\'s sincerity gets under Umbra\'s skin.',
      lines: [['luminent', 'Umbra!{p} You came!'], ['umbra', 'Someone has to make this interesting.'], ['luminent', 'I\'m glad you\'re here.'], ['umbra', '...Stop saying that.']],
      wa: [['luminent', 'Good game, Umbra.'], ['umbra', 'Hmph.{p} ...Good game.']], wb: [['umbra', 'The shadow gets the last word.'], ['luminent', 'You always say that!']] },
    { a: 'luminent', b: 'bulwark', kind: 'Guardian & ward',
      lore: 'Bulwark was guarding a gate when a child climbed a hill beside it every night to wave at the sky. He was the only one who never laughed. Without a word, he started standing between that child and the cliff edge. Nobody has ever asked him to stop.',
      pro: 'Luminent takes braver risks. Bulwark finally has someone worth the gate.', con: 'Bulwark over-protects, and Luminent keeps trying to give him the afternoon off.',
      lines: [['bulwark', 'Stay behind me.'], ['luminent', 'Bulwark, this is the arena.{p} There is no behind.'], ['bulwark', 'Then I will make one.']],
      wa: [['luminent', 'I did it!{p} Bulwark, did you see?'], ['bulwark', 'I always see.{p} Well done.']], wb: [['bulwark', 'Rest now.{p} I will stand watch.'], ['luminent', 'That was a fight, not a nap!']] },
    { a: 'bulwark', b: 'volt', kind: 'Spark & shield',
      lore: 'Volt hit Bulwark\'s shield on his first day with the shard, in the middle of a sprint, at full speed. The shield did not move. Volt came back the next day to try a different angle. He has been counting attempts ever since, and so has Bulwark, with a very different expression.',
      pro: 'Bulwark\'s patience teaches Volt to read a fight. Volt\'s speed keeps Bulwark awake.', con: 'Neither will ever concede a round, so every match ends in an argument about the count.',
      lines: [['volt', 'Bulwark!{p} Round forty-one!'], ['bulwark', 'Forty-two.{p} You ran into the wall earlier.'], ['volt', 'That counts as a hit!'], ['bulwark', 'It does not.']],
      wa: [['bulwark', 'Forty-three.'], ['volt', 'I wasn\'t even-{p} fine.{p} FINE.']], wb: [['volt', 'I got you!{p} Write it down!'], ['bulwark', '...Forty-three.{p} For you.']] },
    { a: 'volt', b: 'zephyr', kind: 'Courier rivals',
      lore: 'Both of them were couriers before the sky cracked. Volt says Zephyr stole his best route. Zephyr says a route cannot be stolen, only beaten. They have raced every street, rooftop and cliff in the Shardlands and have never agreed who came first.',
      pro: 'Each is faster for the other. They have never stopped improving.', con: 'They collide a lot, and neither one will slow down to say sorry.',
      lines: [['zephyr', 'Hey, sparky!'], ['volt', 'Don\'t call me-{p200} where\'d you go?'], ['zephyr', 'Behind you.{p} Still.']],
      wa: [['zephyr', 'Beat you to it!'], ['volt', 'That wasn\'t a start!{p} Rematch!']], wb: [['volt', 'First!{p} FIRST!{p} Say it!'], ['zephyr', 'Fine.{p} First.{p} Next race is mine.']] },
    { a: 'zephyr', b: 'terra', kind: 'A running bet',
      lore: 'Years ago, Zephyr bet Terra that she could cross the Shardlands before he could cross a single field. She won. Terra did not argue. He simply began walking, and has been walking ever since, because he did not agree it was over. He is expected any day.',
      pro: 'Zephyr learned patience. Terra learned that speed exists.', con: 'The bet is still unresolved, and both take it very seriously.',
      lines: [['zephyr', 'Terra!{p} I\'m already at the finish line!'], ['terra', '...{p}Hm.{p} I will be there soon.'], ['zephyr', 'That\'s what you said last time.'], ['terra', 'I was.{p} Right.{p} After you left.']],
      wa: [['zephyr', 'Another one for me!'], ['terra', '...{p}The bet is not closed.']], wb: [['terra', 'I arrived.'], ['zephyr', 'That doesn\'t count!{p} ...Does it count?']] },
    { a: 'terra', b: 'tide', kind: 'Stone & sea',
      lore: 'The sea wears the stone down, and the stone shapes the shore. Terra and Tide have never been in a hurry about anything, least of all each other. Their longest match lasted eleven hours, and nobody is certain who was winning.',
      pro: 'The calmest pair in the arena. Nobody else makes either of them feel so unhurried.', con: 'They can wait each other out forever, and have.',
      lines: [['tide', 'We have all day.'], ['terra', 'We have all year.'], ['tide', '...I\'ll bring snacks.']],
      wa: [['terra', '...{p}Hm.{p} Good.'], ['tide', 'Eleven hours was nicer.']], wb: [['tide', 'The sea won.'], ['terra', 'The sea always does.{p} Eventually.']] },
    { a: 'tide', b: 'ember', kind: 'Fire & water',
      lore: 'The first thing Ember ever did to Tide was yell. The first thing Tide did back was nothing at all. He has not recovered. She is not trying to put him out; she is trying to work out how much of him is shouting and how much is something else. He knows. He hates that she knows.',
      pro: 'Ember learns that someone can stand still and not be afraid. Tide learns that loud is not the same as angry.', con: 'He takes her calm as an insult. She takes his temper as a puzzle. Steam gets everywhere.',
      lines: [['ember', 'Quit looking at me like that!'], ['tide', 'Like what?'], ['ember', 'Like you\'re waiting for me to burn out!'], ['tide', 'I am.{p} It\'s very interesting.']],
      wa: [['tide', 'The tide came in.'], ['ember', 'I SLIPPED.{p} That\'s all.{p} I slipped!']], wb: [['ember', 'WHO\'S HOT NOW?!'], ['tide', 'Still you.{p} Quite literally.']] },
    { a: 'ember', b: 'umbra', kind: 'Needle & fuse',
      lore: 'Umbra has discovered that there is no more entertaining sound than Ember losing his temper, and has decided to listen as often as possible. Ember has discovered that being predicted is worse than being beaten. Neither is willing to walk away from it.',
      pro: 'Umbra\'s tricks force Ember to think before he swings. Ember keeps Umbra honest, for once.', con: 'Ember hates being read. Umbra loves being hated. It never ends well for the furniture.',
      lines: [['umbra', 'Pick a card, Ember.'], ['ember', 'I\'ll BURN your deck!'], ['umbra', 'That was the card.']],
      wa: [['umbra', 'Right on time.'], ['ember', 'You PLANNED that!']], wb: [['ember', 'HAH!{p} Didn\'t see THAT coming, did you?!'], ['umbra', '...Actually, I did.{p} But well done.']] },
    { a: 'luminent', b: 'zephyr', kind: 'Friends',
      lore: 'Zephyr was the first person to ask Luminent what the star was like. Luminent said it was warm and a little shy. Zephyr said that she would race it someday. They are the only two people who have never been in a fight that was not also a game.',
      pro: 'Easy, honest, and fast: they push each other without keeping score.', con: 'Neither can ever sit still long enough to finish a conversation.',
      lines: [['luminent', 'Zephyr!{p} Want to look at the stars?'], ['zephyr', 'After the race!'], ['luminent', 'There\'s a race?'], ['zephyr', 'There\'s always a race!']],
      wa: [['luminent', 'That was wonderful!{p} Again?'], ['zephyr', 'Again!{p} Again!{p} Again!']], wb: [['zephyr', 'Got you!'], ['luminent', 'You were so fast!']] },
    { a: 'ember', b: 'volt', kind: 'Loud allies',
      lore: 'Ember and Volt are the two loudest people in the Shardlands, and they have been arguing for years about which of them is louder. They are, in every sense that matters, best friends. Neither would ever say it. Both would fight anyone who said otherwise.',
      pro: 'No one is as relentless as these two together, and neither is ever lonely.', con: 'Nobody within a hundred metres can have a quiet conversation.',
      lines: [['ember', 'VOLT!{p} Shut up!'], ['volt', 'I\'m not talking!'], ['ember', 'You\'re vibrating LOUDLY!']],
      wa: [['ember', 'I WIN.{p} Say it!'], ['volt', 'You win!{p} Again!{p} AGAIN!']], wb: [['volt', 'YES!{p} YES!{p} Louder!'], ['ember', '...Tch.{p} Good one.']] },
    { a: 'bulwark', b: 'terra', kind: 'Two walls',
      lore: 'They have never fought each other, because neither one has ever found a reason to move. The stand-off lasted nine days before the referee that does not exist called it a draw. They have a deep and silent respect for each other, which both would deny, in a way that takes four minutes.',
      pro: 'The only pair in the arena who never feel they have to prove anything.', con: 'The match history is extremely boring. The crowd has stopped attending.',
      lines: [['bulwark', 'Terra.'], ['terra', 'Bulwark.'], ['bulwark', '...'], ['terra', '...']],
      wa: [['bulwark', 'Well done.'], ['terra', '...{p}Yes.']], wb: [['terra', '...{p}Hm.{p} Good.'], ['bulwark', 'Good.']] },
    { a: 'umbra', b: 'tide', kind: 'Salesman & sea',
      lore: 'Umbra tried to sell Tide a trick on the first day of the arena. She listened to the whole pitch, thanked him, and bought nothing. He has been trying to impress her ever since, and she has been enjoying the effort.',
      pro: 'Umbra gets someone to perform for. Tide gets a front-row seat.', con: 'He thinks she is ignoring him. She thinks he is the best show in the arena.',
      lines: [['umbra', 'Pick a card.'], ['tide', 'The sea doesn\'t play cards.'], ['umbra', 'Neither do I.{p} Pick.']],
      wa: [['umbra', 'And that is the trick.'], ['tide', 'Lovely.{p} I enjoyed that.']], wb: [['tide', 'The sea keeps its secrets.'], ['umbra', 'So do I.{p} Mostly.']] },
];
export const EXTRA_BONDS = [
    { a: 'driller', b: 'ember', kind: 'Two loud engines',
      lore: 'Ember saw the Driller climb out of a hole that should not have been there and decided, on the spot, that he was a rival. The Driller had not noticed there was a contest. Ember has been explaining the contest to him ever since, at volume.',
      pro: 'Ember\'s fury gives the Driller something to push against. The Driller\'s calm drives Ember to practise harder than he ever has.', con: 'Ember wants a fight about everything. The Driller keeps asking what the fight is for.',
      lines: [['ember', 'YOU!{p} DIGGER!{p} I\'m going to be the FINAL BOSS!'], ['driller', 'Of what?'], ['ember', 'OF EVERYTHING!{p}\nDON\'T ASK ME WHAT!']],
      wa: [['driller', 'Straight through.{p} Sorry.'], ['ember', 'DON\'T BE SORRY!{p} BE BETTER!']], wb: [['ember', 'WHO\'S THE HOTTEST NOW?!'], ['driller', 'You.{p} Congratulations.{p}\nWas that the contest?']] },
    { a: 'driller', b: 'terra', kind: 'Above and below',
      lore: 'Terra has stood still on the same ground for longer than anyone remembers. The Driller spends his life under it. They met when the Driller\'s tunnel came up underneath Terra\'s feet. Terra said nothing for a full minute. Then he asked, quietly, if the ground was all right.',
      pro: 'Terra respects anyone who takes the ground seriously. The Driller finally has someone who never asks him to hurry.', con: 'Terra does not like it when the floor is full of holes. The Driller cannot not dig.',
      lines: [['driller', 'Hey, Terra.{p} I think I found a seam under you.'], ['terra', '...{p}Do not.'], ['driller', 'Just looking.']],
      wa: [['driller', 'Thanks for standing still.'], ['terra', '...{p}I always do.']], wb: [['terra', '...{p}Hm.{p} Good.'], ['driller', 'You held the floor.{p} Better than anyone.']] },
    { a: 'driller', b: 'umbra', kind: 'Things that appear',
      lore: 'Umbra appears out of nowhere. The Driller appears out of the floor. They have each tried to startle the other and failed every time, because neither is ever surprised by a thing arriving from the wrong direction.',
      pro: 'Each is the only person who does not flinch when the other shows up.', con: 'Neither can ever tell who got there first.',
      lines: [['umbra', 'Boo.'], ['driller', 'Hi, Umbra.'], ['umbra', '...You could at least pretend.']],
      wa: [['driller', 'Was that the trick?{p} Good trick.'], ['umbra', 'It was meant to be a different one.']], wb: [['umbra', 'And for my next trick:{p} victory.'], ['driller', 'Where did you come out?{p} I want to dig there.']] },
];
const ALL_BONDS = () => BONDS.concat(EXTRA_BONDS);
export const bondOf = (x, y) => ALL_BONDS().find((b) => (b.a === x && b.b === y) || (b.a === y && b.b === x)) || null;
export const bondsOf = (id) => ALL_BONDS().filter((b) => b.a === id || b.b === id);

// what a character says when nobody in the match has a bond with them, when they win, and when they lose
export const TAUNT = {
    luminent: 'Good luck!{p} Truly!', bulwark: 'Come when you are ready.{p} I will be.', zephyr: 'Catch me if you can!{p} Or don\'t.',
    ember: 'HEY!{p} Yeah, you!{p} Don\'t blink!', tide: 'Take your time.{p} I will.', volt: 'Ready?{p200} Ready?{p200} GO!',
    umbra: 'A lovely evening for a mistake.', terra: '...{p}I am here.', driller: 'Wall?{p} Floor?{p} Ceiling?{p}\nDoesn\'t matter.',
};
export const WIN = {
    luminent: 'That was fun!{p} Again?', bulwark: 'Well fought.{p} Rest.', zephyr: 'Too slow!{p} ...Kidding.{p} Mostly.',
    ember: 'WHO\'S THE HOTTEST NOW?!', tide: 'The sea always comes back.', volt: 'Did I win?{p} I won!{p}\nDid I-', umbra: 'And for my next trick:{p} victory.', terra: '...{p}Hm.{p} Good.', driller: 'Straight through.{p} Same as always.',
};
export const LOSE = {
    luminent: 'Oh!{p} You were wonderful.', bulwark: 'I was not ready.{p} I will be.', zephyr: 'Rematch!{p} Now!{p} Right now!',
    ember: '...Tch.{p} One more.{p} ONE more.', tide: 'The tide goes out.{p} It also comes in.', volt: 'How-{p} when did-{p} again!',
    umbra: 'Hm.{p} A card I missed.', terra: '...{p}I will think about this.{p} For a while.', driller: 'Huh.{p} That one did not give.{p}\nI will dig around it.',
};
// lines for the start of a match / after a win, between two characters
export function startLines(x, y) { const b = bondOf(x, y); return b ? b.lines.map(([who, t]) => ({ who, t })) : [{ who: x, t: TAUNT[x] }, { who: y, t: TAUNT[y] }]; }
export function winLines(winner, loser) {
    if (winner === loser) return [{ who: winner, t: WIN[winner] }];
    const b = bondOf(winner, loser);
    if (!b) return [{ who: winner, t: WIN[winner] }, { who: loser, t: LOSE[loser] }];
    return (b.a === winner ? b.wa : b.wb).map(([who, t]) => ({ who, t }));
}

// ---------------------------------------------------------------- the circle, as a chapter
const circleChapter = (only) => {
    const list = only ? bondsOf(only) : BONDS, out = [];
    if (!only) out.push(B('circle', 'ring', null, 'Eight shards, and they did not land far apart.\nOver time they settled into a circle.'), B('circle', 'ring', null, 'A ring of eight bonds, and a few ropes across it.\nHere is how each one tied.'));
    else if (only === 'driller') out.push(B('bearer', 'story', null, '*The Driller* is tied to ' + list.length + ' others, but not to the ring. He is the only one who did not fall into it.', { ch: 'driller' }));
    else out.push(B('circle', 'ring', null, '*' + WHO_NAME[only] + '* is tied to ' + list.length + ' others.\nHere is how.', { pair: null, focus: only }));
    for (const b of list) {
        if (b.a === 'driller' || b.b === 'driller') {                    // the ring has eight nodes: the Driller\'s ties are told on his own scene
            out.push(B('bearer', 'story', null, '*' + WHO_NAME[b.a] + '  &  ' + WHO_NAME[b.b] + '*  ·  ' + b.kind + '\n' + b.lore, { ch: 'driller' }), B('bearer', 'story', null, '*Gets from it:* ' + b.pro + '\n*Grinds on:* ' + b.con, { ch: 'driller' }));
            for (const [who, t] of b.lines) out.push(B('bearer', 'talk', who, t, { ch: 'driller' }));
            continue;
        }
        out.push(B('circle', 'pair', null, '*' + WHO_NAME[b.a] + '  &  ' + WHO_NAME[b.b] + '*  ·  ' + b.kind + '\n' + b.lore, { pair: [b.a, b.b] }));
        out.push(B('circle', 'pair', null, '*Gets from it:* ' + b.pro + '\n*Grinds on:* ' + b.con, { pair: [b.a, b.b] }));
        for (const [who, t] of b.lines) out.push(B('circle', 'pair', who, t, { pair: [b.a, b.b] }));
    }
    if (only === 'driller') out.push(B('bearer', 'talk', 'voice', 'THAT IS THE DRILLER\'S CIRCLE.{p} IT IS NOT A CIRCLE.{p} IT IS A TUNNEL.', { ch: 'driller' }));
    else out.push(B('circle', 'ring', 'voice', only ? 'THAT IS ' + WHO_NAME[only].toUpperCase() + '\'S CIRCLE.{p} DO NOT STAND IN THE MIDDLE.' : 'THAT IS THE CIRCLE.{p} DO NOT STAND IN THE MIDDLE.', { pair: null }));
    return out;
};
CHAPTERS.splice(9, 0, { id: 'circle', title: 'The Circle', sub: 'Who is tied to whom', beats: () => circleChapter(null) });
export const circleBeats = circleChapter;

// ---------------------------------------------------------------- the driller (an original character, the only human who took the power)
export const DRILLER = {
    title: 'The Driller', shard: 'NONE: HE DUG',
    intro: 'The eighth shard had a pair of hands waiting. The ninth never fell. *Somebody went down to get it.*',
    line: 'Everybody else got handed a piece.{p}\nI went and *dug*.',
    story: 'The Driller was a miner who was underground when the sky cracked. Every other bearer was chosen by a falling shard; The Driller is the only person who took the Luminary\'s power instead of being given it. He followed the crack down to its root, past rock and root and old stars, and drilled the light straight out of the ground. His right arm has been a brass drill ever since. It is warm. It hums. It does not stop when asked politely.',
    bond: 'He is the only human here who was *not* chosen. The eight do not know whether to envy him or worry about him. He has not decided either.',
    quirk: 'Digs a hole under every stage before the match, in case it is needed. It never is. He does it anyway.'
};
CHAPTERS.push({ id: 'driller', title: 'The Driller', sub: 'The only one who took it', beats: () => [
    B('bearer', 'in', null, DRILLER.intro, { ch: 'driller' }), B('bearer', 'talk', 'driller', DRILLER.line, { ch: 'driller' }),
    B('bearer', 'story', null, DRILLER.story, { ch: 'driller' }), B('bearer', 'story', null, DRILLER.bond, { ch: 'driller' }),
    B('bearer', 'story', null, 'Habit: ' + DRILLER.quirk, { ch: 'driller' }),
    B('bearer', 'talk', 'voice', 'THE VOICE HAS NOT SEEN ANYONE ARRIVE BY DIGGING BEFORE.{p}\nTHE VOICE HAS NOTED IT.{p} THE VOICE HAS NOT COMPLAINED.', { ch: 'driller' }),
] });

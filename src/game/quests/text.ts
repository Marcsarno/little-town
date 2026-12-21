// Every word the quests say, in one place, so jokes can be changed without touching code
// (docs/QUESTS.md section 1: at most about 8 short words a bubble, second-grade words, funny first,
// never mean, nobody is told off; Baxter and Gumdrop are never in trouble, they are just silly).
//
// A line is [who, text]. who: mom, dad, lilah, djadju, babcia, gumdrop, baxter, arianna, and out in town
// kayla, harper, theo (Coach Theo), clerk (the shoe store), nora (Ms. Nora at school), rafa (Coach Rafa, jiu-jitsu),
// pippa (the squishy shop) and maya and jo (her classmates).
// `strip` is what the quest strip under the top band says for a step (3 to 6 words).
// `say` is said when the step begins (one tap each to go on), `after` when it is done.
// `quips` are little lines she says by herself while she does a step (they go away on their own).
import type { Who } from './types';

export type Line = [Who, string];

export const UI = {
  /** The reward card. */
  cardTitle: 'Quest done!',
  cardReplay: 'Done again!',
  cardStars: 'stars',
  cardBubbles: 'bubbles',
  cardKeepsake: 'New on your shelf!',
  cardTap: 'Tap to go on',
  /** The strip when the step is in another place: "Drive to the <place>", or "Go home". */
  driveTo: 'Drive to the',
  goHome: 'Go home',
  /** The strip once she is parked at the place the step is in (the town's "Go in" button shows): */
  goIn: 'Go in!',
  /** The grandparents come over for a quest (the doorbell, then they walk in from the front door). */
  arrived: 'Babcia and Djadju are here!',
};

/** Who is talking: a small face in front of every bubble, for a reader who is just starting. */
export const FACE: Record<Who, string> = {
  mom: '👩', dad: '👨', lilah: '👧', djadju: '👴', babcia: '👵', gumdrop: '🧝', baxter: '🐶', arianna: '😊',
  kayla: '👩‍🦰', harper: '🧒', theo: '🧢', clerk: '🙋', nora: '👩‍🏫', rafa: '🥋', pippa: '🧸', maya: '👧', jo: '👦',
  gregory: '👦🏼',
};

/**
 * Baxter's tutorial (src/game/tutorial.ts, docs/INTERACTION.md): the first Play only, under 40 seconds, Baxter says
 * it all. Its one rule: when you don't know what to do, tap Baxter (he shows the way if she wants).
 */
export const TUTORIAL = {
  hi: 'Woof! Hi, Ari! Follow me!',
  sparkle: 'Sparkles mean: something to do!',
  pet: 'Pet me! Tap the big button!',
  petButton: 'Pet Baxter',
  petted: 'Woof! I love you!',
  lead: 'Lost? Tap me for help!',
  skip: 'Skip',
};

/** The action button's word when she stands by the quest giver (the "!" over them does the same). */
export const TALK = { label: 'Talk', icon: '💬' };

export const TEXT = {
  // ---------------------------------------------------------------- 1 shoe
  shoe: {
    title: 'The Shoe Situation',
    keepsake: 'A tiny golden shoe',
    intro: [
      ['babcia', 'Ari! Look in my shoe!'],
      ['babcia', 'Baxter made a stinky surprise!'],
      ['arianna', 'Pee-yoo! Baxter!'],
      ['baxter', '...'],
    ] as Line[],
    outside: {
      strip: 'Take the shoe outside',
      /** What each of the family says when the stink goes by (once each). */
      react: { mom: 'Pee-yoo!', dad: 'Hold it far away!', lilah: 'Stinky! Stinky!', djadju: 'My glasses are foggy!', babcia: 'Hurry, Ari!' } as Record<string, string>,
      after: [['arianna', 'Fresh air! Phew!']] as Line[],
    },
    bin: {
      strip: 'Drop it in the bin',
      button: 'Throw away',
      flies: 'Bzz! Yay!',
      after: [['arianna', 'Bye-bye, stinky shoe!']] as Line[],
    },
    wash: {
      strip: 'Wash your hands',
      button: 'Wash hands',
      after: [['arianna', 'Squeaky clean!'], ['arianna', 'Now Babcia needs new shoes!'], ['arianna', 'Let us drive to the shoe store!']] as Line[],
    },
    store: {
      strip: 'Pick shoes for Babcia',
      ask: 'Shoes for Babcia? Try some!',
      /** The clerk laughs at each silly pair. */
      laugh: { shoes_clown: 'Honk honk! Ha ha!', shoes_flippers: 'Ha! For the pool!', shoes_skates: 'Whee! Too fast!' } as Record<string, string>,
      box: 'Perfect for Babcia!',
      after: [['arianna', 'Babcia will love them!']] as Line[],
      /** The store with no quest on. */
      hello: 'Hi! Try on some shoes!',
    },
    give: {
      strip: 'Bring them to Babcia',
      after: [
        ['babcia', 'So comfy! Thank you, Ari!'],
        ['arianna', 'Where is Baxter?'],
        ['arianna', 'I see your tail, Baxter!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 2 cookies
  cookies: {
    title: 'The Cookie Crumb Trail',
    keepsake: 'A cookie with one bite',
    intro: [
      ['dad', 'My cookies! They are gone!'],
      ['dad', 'Only crumbs are left. Hmm...'],
      ['arianna', 'I will find the cookie thief!'],
    ] as Line[],
    crumbs: {
      strip: 'Follow the crumbs',
      quips: [['arianna', 'Baxter! You are eating the clues!']] as Line[],
      after: [['arianna', 'The crumbs stop here!']] as Line[],
    },
    thief: {
      strip: 'Find the cookie thief',
      after: [
        ['gumdrop', 'Zzz... more cookies... zzz...'],
        ['arianna', 'Gumdrop! Your tummy is SO round!'],
        ['gumdrop', 'Oops! They were very yummy.'],
        ['arianna', 'Dad still needs a cookie. Let us bake!'],
      ] as Line[],
    },
    bake: {
      strip: 'Bake new cookies',
      button: 'Bake cookies',
      after: [['arianna', 'Warm cookies! One for Dad!']] as Line[],
    },
    give: {
      strip: 'Give Dad a cookie',
      after: [
        ['dad', 'Mmm! The best cookie ever!'],
        ['gumdrop', 'BURRRP!'],
        ['dad', 'Elf? What elf? I see no elf.'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 3 socks
  socks: {
    title: 'The Sock Thief',
    keepsake: 'A sock puppet',
    intro: [
      ['mom', 'Where do the socks go?'],
      ['mom', 'We all have one cold foot!'],
      ['arianna', 'I will find them, Mom!'],
    ] as Line[],
    find: {
      strip: 'Find 5 socks',
      // one quip per hiding place (the hiding places are in home.ts SOCK_SPOTS)
      piano: [['arianna', 'A sock in the piano!']] as Line[],
      fridge: [['arianna', 'A cold, cold sock!']] as Line[],
      tree: [['arianna', 'A sock on the tree!']] as Line[],
      plant: [['arianna', 'A sock flower! Silly!']] as Line[],
      head: [['arianna', 'Lilah! A sock on your head!']] as Line[],
    },
    give: {
      strip: 'Bring them to Mom',
      after: [
        ['mom', 'Five socks! You are a sock hero!'],
        ['baxter', 'Woof! Woof!'],
        ['mom', 'Baxter! That sock is MINE!'],
        ['arianna', 'Ha ha! Nice hat, Baxter!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 0 pierogi (the opening quest, Dec 20)
  pierogi: {
    title: 'Pierogi with Babcia',
    keepsake: 'A smiling pierogi',
    intro: [
      ['babcia', 'Ari! Today I teach you my pierogi.'],
      ['babcia', 'From scratch, like my Babcia taught me!'],
      ['arianna', 'Yes! I love pierogi!'],
    ] as Line[],
    wash: {
      strip: 'Wash your hands',
      button: 'Wash hands',
      say: [['babcia', 'First, we wash our hands! To the sink!']] as Line[],
    },
    cook: {
      strip: 'Make pierogi with Babcia',
      button: 'Make pierogi',
      say: [['babcia', 'So clean! Now come and cook with me!']] as Line[],
    },
    give: {
      strip: 'Bring the pierogi to Djadju',
      after: [
        ['djadju', 'Pierogi! Who made these?'],
        ['arianna', 'Me and Babcia!'],
        ['djadju', 'Mmm! Just like my mama made!'],
        ['babcia', 'She is a real pierogi chef!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 4 snore
  snore: {
    title: "Djadju's Snore",
    keepsake: "Djadju's sleepy pillow",
    intro: [
      ['djadju', 'SNNNORRRK... zzz...'],
      ['babcia', 'Lunch is soon, Ari.'],
      ['babcia', 'Wake up Djadju. Gently!'],
    ] as Line[],
    piano: {
      strip: 'Play him a song',
      after: [
        ['djadju', 'Zzz... la la la... zzz...'],
        ['arianna', 'He snores in tune!'],
      ] as Line[],
    },
    baxter: {
      strip: 'Ask Baxter to help',
      button: 'Baxter, go!',
      after: [
        ['djadju', 'Hee hee! That tickles... zzz...'],
        ['arianna', 'Still asleep! Wow.'],
      ] as Line[],
    },
    cook: {
      strip: 'Cook pierogi',
      button: 'Cook pierogi',
      say: [['babcia', 'Our pierogi! Let us cook some.'], ['babcia', 'The smell will wake him!']] as Line[],
    },
    give: {
      strip: 'Tell Djadju lunch is ready',
      after: [
        ['djadju', 'PIEROGI?!'],
        ['djadju', 'I was not asleep!'],
        ['babcia', 'Works every time!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 5 art
  art: {
    title: "Lilah's Masterpiece",
    keepsake: "Lilah's scribble",
    intro: [
      ['lilah', 'Ari! Look! I made ART!'],
      ['arianna', 'Lilah! That is the WALL!'],
      ['lilah', 'Baxter is art too!'],
      ['arianna', 'Quick, before Mom sees!'],
    ] as Line[],
    scrub: {
      strip: 'Scrub the wall',
      button: 'Scrub the wall',
      quips: [['arianna', 'Scrub, scrub, scrub!']] as Line[],
      after: [['lilah', 'Bye bye, wall art!'], ['arianna', 'Now Baxter! He is full of crayon!']] as Line[],
    },
    bath: {
      strip: 'Give Baxter a bath',
      button: 'Wash Baxter',
      after: [
        ['arianna', 'The water is a RAINBOW!'],
        ['baxter', 'Woof! Woof!'],
        ['arianna', 'Lilah can draw on paper! We frame it!'],
      ] as Line[],
    },
    frame: {
      strip: "Frame Lilah's paper drawing",
      button: 'Hang it up',
      give: [['lilah', 'Here! My best one!']] as Line[],
      after: [['lilah', 'Now it is on the RIGHT wall!']] as Line[],
    },
    mom: {
      strip: 'Here comes Mom!',
      after: [
        ['mom', 'What lovely art!'],
        ['lilah', 'I made it all by myself!'],
        ['mom', 'And what a clean wall... hmm!'],
        ['arianna', 'Hee hee!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- 6 ducks (in the town, Kayla)
  ducks: {
    title: 'The Duck Parade',
    keepsake: 'A rubber duck',
    call: 'Kayla wants you by the park',
    intro: [
      ['kayla', 'Ari! The ducks walked out!'],
      ['kayla', 'They think you are their mama!'],
      ['arianna', 'Come on, ducks! To the pond!'],
    ] as Line[],
    honk: {
      strip: 'Honk to call the ducks',
      button: 'Honk',
      after: [['kayla', 'Quack quack! Here they come!']] as Line[],
    },
    lead: {
      strip: 'Lead them to the pond',
      wait: 'Wait for the ducks',
      wander: 'Little duck! Come back!',
      wanderStrip: 'Honk for the little duck',
      back: 'Good duck!',
    },
    splash: {
      strip: 'Splash!',
      after: [['kayla', 'You did it! Bye, ducks!']] as Line[],
    },
  },
  // ---------------------------------------------------------------- 7 balls (Coach Theo at the tennis club)
  balls: {
    title: "Coach Theo's Runaway Balls",
    keepsake: 'A sparkly tennis ball',
    call: 'Coach Theo needs you',
    intro: [
      ['theo', 'Oh no! My ball basket tipped!'],
      ['theo', 'The balls rolled all over town!'],
      ['arianna', 'I will find them all!'],
    ] as Line[],
    find: {
      strip: 'Find 6 balls in town',
      pond: 'Splash! One was in the pond!',
      harper: 'My ball! Trade for a high five?',
      button: 'High five',
      thanks: 'Yay! Here you go!',
      got: 'Got one!',
      all: [['arianna', 'All six! Back to Coach Theo!']] as Line[],
    },
    hit: {
      strip: 'Hit them back in the basket',
      cheer: ['In it!', 'Great shot!', 'Yes!', 'Super!', 'Wow!', 'All six!'],
      after: [['theo', 'Thank you, Ari! You are a star!']] as Line[],
    },
  },
  // ---------------------------------------------------------------- 8 gi (Mom; the yard, then the jiu-jitsu gym)
  gi: {
    title: 'Stinky Gi Day',
    keepsake: 'A bar of soap',
    intro: [
      ['mom', 'Ari! Your gi bag... sniff...'],
      ['mom', 'It sat there ALL week!'],
      ['arianna', 'Pee-yoo! Even the fly says yuck!'],
      ['mom', 'Wash it for jiu-jitsu today!'],
    ] as Line[],
    wash: {
      strip: 'Wash the gi',
      button: 'Wash the gi',
      after: [['arianna', 'Oops! Bubbles everywhere!']] as Line[],
    },
    hang: {
      strip: 'Hang it to dry',
      button: 'Hang the gi',
      after: [['arianna', 'Dry, gi, dry!']] as Line[],
    },
    catch: {
      strip: 'Catch Baxter!',
      grab: [['baxter', 'Woof! A new toy!'], ['arianna', 'Baxter! That is my belt!']] as Line[],
      /** Each time he gets away (he gets slower every time). */
      dodge: ['Woof! Too slow!', 'Woof woof! Hee hee!', 'Huff... puff...'],
      after: [['baxter', '...flop.'], ['arianna', 'Got it! Now off to jiu-jitsu!']] as Line[],
    },
    dojo: {
      strip: 'Go to jiu-jitsu',
      sniff: 'Sniff, sniff...',
      fresh: 'FRESH!',
      after: [['rafa', 'FRESH! What a clean gi!'], ['arianna', 'I washed it myself!']] as Line[],
    },
  },
  // ---------------------------------------------------------------- 9 hamster (Ms. Nora at school)
  hamster: {
    title: 'Professor Nibbles Escapes',
    keepsake: 'A tiny hamster',
    call: 'Ms. Nora needs you at school',
    intro: [
      ['nora', 'Ari! Look at the cage!'],
      ['nora', 'Professor Nibbles got out!'],
      ['arianna', 'Do not worry! I will find him!'],
    ] as Line[],
    pencils: {
      strip: 'Follow the chewed pencils',
      /** One for each pencil she gets to. */
      crunch: ['Chewed!', 'More nibbles!', 'He went this way!', 'Outside!'],
      after: [['nora', 'Look! He left a clue card!']] as Line[],
    },
    clue: {
      strip: 'Read the clue',
      title: 'Clue',
      yes: ['Yes! Let us look!', 'Good reading! Go!', 'You got it!'],
      /** What is there at the first two spots, and at the third. */
      crumb: 'A nibbled crumb! He was here!',
      prints: 'Tiny footprints! So close!',
      peek: 'Peek-a-boo! There he is!',
    },
    carrot: {
      strip: 'Give him the carrot',
      button: 'Carrot',
      after: [['arianna', 'Nibble, nibble! He is so soft!']] as Line[],
    },
    cage: {
      strip: 'Take him home to his cage',
      button: 'Back to class',
      after: [['nora', 'Hooray! Thank you, Ari!'], ['arianna', 'Sleep well, Professor Nibbles!']] as Line[],
    },
  },
  // ---------------------------------------------------------------- 10 surprise
  surprise: {
    title: "Mom's Surprise",
    keepsake: 'A party hat',
    intro: [
      ['dad', "Psst! Ari! It is Mom's birthday!"],
      ['dad', "Shh! It's a secret!"],
      ['arianna', 'A surprise party? YES!'],
      ['dad', 'First, get her a present!'],
    ] as Line[],
    present: {
      strip: 'Pick a present',
      /** Pippa says these in her own bubble in the shop. */
      pippaAsk: 'A present for Mom? Pick one!',
      pippaWrap: 'Fold, tape, BOW! Ta-da!',
      after: [['arianna', 'Mom will love it!'], ['arianna', 'Now home, to bake her a cake!']] as Line[],
    },
    cake: {
      strip: 'Bake the cake',
      button: 'Bake a cake',
      after: [['arianna', 'A pink birthday cake!'], ['arianna', 'Now the balloons!']] as Line[],
    },
    balloons: {
      strip: 'Hang 3 balloons',
      pick: [['arianna', 'Up, up, balloon!']] as Line[],
      tie: [['arianna', 'Stay there, balloon!']] as Line[],
    },
    distract: {
      strip: 'Quick! Distract Mom!',
      coming: [['mom', 'Hmm? What is going on in there?']] as Line[],
      /** The one big button: the first time, the second time. */
      buttons: [{ label: 'Piano crash!', icon: '🎹' }, { label: 'Baxter, speak!', icon: '🐶' }],
      /** After a press: the first time (the piano), the second time (Baxter). */
      fooled: [
        [['mom', 'Wow! What a... song! I will stay out here.']],
        [['baxter', 'WOOF! WOOF! WOOOOF!'], ['mom', 'A walk? Okay, okay! More garden!']],
      ] as Line[][],
      /** Nobody pressed: she gets to the door anyway, covers her eyes. */
      peek: [['mom', 'I see nothing! NOTHING!']] as Line[],
    },
    party: {
      strip: 'Bring Mom in',
      /** The strip once everyone has popped up. */
      during: 'Surprise!',
      button: 'Come in, Mom!',
      call: [['arianna', 'Mom! Come in! Quick!'], ['mom', 'Okay, okay! What is it?']] as Line[],
      after: [
        ['dad', 'SURPRISE!'],
        ['mom', 'For ME?! Oh my goodness!'],
        ['lilah', 'Happy birthday, Mommy!'],
        ['baxter', 'Woof! Woof! Woof!'],
        ['mom', 'The best birthday EVER!'],
      ] as Line[],
    },
  },

  // ---------------------------------------------------------------- quests 11 to 20 (the home ones: home2.ts)
  bathrun: {
    title: "Baxter's Bath Escape",
    keepsake: 'Bath duckie',
    intro: [['mom', 'Baxter! Time for a BATH!']] as Line[],
    /** He hears "bath": ears up, a freeze, gone. */
    escape: [['arianna', 'He ran away!'], ['mom', 'Find him, Ari!']] as Line[],
    find: {
      strip: 'Find Baxter',
      button: 'Peek!',
      /** Said when she is near each hiding place (the giveaway), then when she peeks. */
      near: ['I see a tail!', 'Why is the basket moving?', 'Two eyes in the tent!'],
      peek: [
        [['baxter', 'Yip!'], ['arianna', 'Come back!']],
        [['arianna', "Baxter! Those are Dad's undies!"]],
        [['arianna', 'GOT you!'], ['baxter', 'Woof...']],
      ] as Line[][],
    },
    carry: {
      strip: 'Carry him to the tub',
      quip: 'He is stiff as a plank!',
      salute: { lilah: 'Bye bye, Baxter!', dad: 'Be brave, buddy!' } as Record<string, string>,
    },
    scrub: { strip: 'Scrub scrub!', button: 'Scrub scrub!' },
    shake: {
      strip: 'Uh oh...',
      after: [['mom', 'Eek!'], ['dad', '...I am fine.']] as Line[],
    },
    dry: {
      strip: 'Dry him off',
      button: 'Dry him off',
      after: [['arianna', 'He is a PUFFBALL!'], ['mom', 'Squeaky clean!']] as Line[],
    },
  },
  pancake: {
    title: 'The Giant Pancake',
    keepsake: 'Tiny pancake',
    intro: [
      ['djadju', 'When I was a boy...'],
      ['djadju', 'I flipped a pancake to the MOON!'],
      ['arianna', 'No way!'],
      ['djadju', 'Let us make a GIANT one!'],
    ] as Line[],
    mix: { strip: 'Mix the batter', button: 'Mix the batter' },
    flip: { strip: 'Flip it!', button: 'Flip it!', count: ['ONE!', 'TWO!', 'THREE!'] },
    stuck: {
      strip: 'Where did it go?',
      after: [['arianna', 'It is stuck on the CEILING!'], ['djadju', 'See? Almost the moon!']] as Line[],
    },
    down: {
      strip: 'Get it down',
      button: 'Poke it!',
      after: [['lilah', 'Djadju has a pancake hat!'], ['djadju', 'Hat? What hat?']] as Line[],
    },
    eat: {
      strip: 'Eat pancakes!',
      button: 'Eat!',
      after: [['dad', 'Mmm!'], ['babcia', 'The best pancakes!'], ['djadju', 'Next time... the moon!']] as Line[],
    },
  },
  tooth: {
    title: "Lilah's Lost Tooth",
    keepsake: 'Tooth box',
    intro: [['lilah', 'My toof fell out!'], ['lilah', 'And now it is LOST!']] as Line[],
    find: {
      strip: "Find Lilah's tooth",
      button: 'Look!',
      found: [
        [['arianna', 'A coin, a sock...'], ['arianna', 'and a VERY old cookie!']],
        [['arianna', "Just Baxter's bone!"]],
        [['arianna', 'Found it! In the apple!']],
      ] as Line[][],
    },
    box: {
      strip: 'Put it in the tooth box',
      button: 'Tooth box',
      after: [['lilah', 'Now the tooth fairy can come!']] as Line[],
    },
    night: [['lilah', 'Good night!'], ['arianna', 'Shh... Lilah is asleep.']] as Line[],
    sneak: { strip: 'Tiptoe! Lilah is asleep', button: 'Under the pillow' },
    fairy: { strip: 'Who is that?' },
    morning: [['lilah', 'A COIN! The fairy came!'], ['arianna', 'Hee hee!']] as Line[],
  },
  snack: {
    title: 'Midnight Snack Mission',
    keepsake: 'Golden spoon',
    intro: [['arianna', 'Grrrumble...'], ['arianna', 'My tummy is SO hungry!'], ['arianna', 'I know! Ice cream!']] as Line[],
    sneak: {
      strip: 'Tiptoe to the kitchen',
      quiet: 'Shh! Freeze!',
      mumble: 'Mmm... pierogi...',
    },
    freezer: {
      strip: 'Open the freezer',
      button: 'Open the freezer',
      dad: [['dad', 'Shh!'], ['arianna', 'DAD?!']] as Line[],
      mom: [['mom', 'Shh!']] as Line[],
      babcia: [['babcia', 'Shh!']] as Line[],
      djadju: [['djadju', 'Shh! Pierogi?']] as Line[],
    },
    share: {
      strip: 'Share the ice cream',
      /** The button: "Spoon for Dad" ... */
      spoon: 'Spoon for',
      baxter: 'Lid for Baxter',
      after: [['mom', 'Back to bed, everyone!'], ['dad', 'Shh!']] as Line[],
    },
  },
  photo: {
    title: 'The Family Photo',
    keepsake: 'Family photo',
    intro: [['mom', 'One nice photo.'], ['mom', 'Just ONE.'], ['arianna', 'Easy! I will get everybody!']] as Line[],
    gather: {
      strip: 'Gather everyone',
      button: 'Photo time!',
      come: { djadju: 'Huh? A photo!', lilah: 'You found me!', dad: 'Coming!', babcia: 'One moment!', baxter: 'Woof!' } as Record<string, string>,
    },
    sofa: { strip: 'Sit on the sofa', button: 'Sit down' },
    cheese: {
      strip: 'Say cheese!',
      button: 'Cheese!',
      oops: [
        [['mom', 'Baxter! Down!']],
        [['lilah', 'Ah... ah... CHOO!']],
        [['mom', 'Who is THAT?']],
      ] as Line[][],
      after: [['mom', 'PERFECT!'], ['arianna', 'It goes on the wall!']] as Line[],
    },
  },

  // ---------------------------------------------------------------- quests 14, 15, 18 (away: the park, the club, the gym)
  kite: {
    title: 'Kite Day',
    keepsake: 'A mini kite',
    intro: [['dad', 'Windy day! Let us fly a kite!'], ['arianna', 'Yay! To the park!'], ['dad', 'I will meet you there!']] as Line[],
    drive: {
      strip: 'Drive to the park',
      /** Dad waits at the park with the kite (the kid car has room for her and Baxter only). */
      hello: [['dad', 'Here! Hold the string!']] as Line[],
      /** Parked at the park: out of the car. */
      out: 'Get out!',
    },
    run: {
      strip: 'Run!',
      button: 'Run!',
      /** The kite is up; then a gust takes it into the tree. */
      up: 'It is flying!',
      gust: [['arianna', 'Oh no! The tree ate it!'], ['dad', 'Give it a shake!']] as Line[],
    },
    tree: {
      strip: 'Shake the tree',
      button: 'Shake!',
      /** What falls out first (the kite comes out last). */
      fall: ['A ball!', 'A sock?!', 'Bonk! Ow, my head!', 'QUACK!'],
      kite: 'My kite!',
    },
    clouds: {
      strip: 'Fly through the clouds',
      after: [['dad', 'Five clouds! You are a kite star!'], ['arianna', 'Best kite day EVER!']] as Line[],
    },
  },
  ballbot: {
    title: 'The Ball Robot Goes Bonkers',
    keepsake: 'A tiny dizzy robot',
    call: 'Go to the tennis club',
    /** On offer at the club (the call strip would say "Go to the tennis club" while she is in it). */
    help: 'Help Coach Theo!',
    intro: [['theo', 'Help! My ball robot went bonkers!'], ['theo', 'It will not stop!'], ['arianna', 'I will stop it, Coach!']] as Line[],
    hit: {
      strip: 'Hit 6 balls back',
      go: 'Swipe up to hit!',
      bonk: ['Bonk!', 'Boing!', 'Clang!', 'Bonk!', 'Dizzy!', 'Wobble!'],
    },
    button: {
      strip: 'Hit the red button!',
      say: [['theo', 'Now! Hit the red button!']] as Line[],
      after: [['theo', 'Ow! My bucket!'], ['arianna', 'It is asleep now. Shh!']] as Line[],
    },
    five: {
      strip: 'High five, Coach!',
      button: 'High five!',
      after: [['theo', 'The best robot fixer ever!']] as Line[],
    },
  },
  stripe: {
    title: 'The Stripe',
    keepsake: 'Half of your board',
    call: 'Go to jiu-jitsu',
    /** On offer in the gym (the class waits, kneeling in the line). */
    help: 'Talk to Coach Rafa!',
    intro: [['rafa', 'Ari! Today you can earn a stripe!'], ['arianna', 'A stripe? Really?!'], ['rafa', 'Show me your best combos.']] as Line[],
    combos: {
      strip: 'Show three combos',
      after: [['rafa', 'Super combos! Now the board!']] as Line[],
    },
    board: {
      strip: 'Break the board!',
      button: 'Kick!',
      ready: 'Front kick when it glows!',
      crack: ['CRACK!', 'Hi-YA!'],
      after: [['rafa', 'WOW! Right in two!']] as Line[],
    },
    bow: {
      strip: 'Bow',
      button: 'Bow',
      stripe: 'A new stripe!',
      wrap: 'Here is your stripe!',
      after: [['rafa', 'You earned it, Ari!'], ['arianna', 'I will keep half the board!']] as Line[],
    },
  },

  // ---------------------------------------------------------------- quests 16, 17 (the town and the park; home and school)
  bigsquish: {
    title: 'The Giant Squishy',
    keepsake: 'A mini giant squishy',
    call: 'Pippa needs help at her shop!',
    intro: [['pippa', 'Ari! I ordered a LARGE squishy.'], ['pippa', 'It is as big as a CAR!'], ['arianna', 'And it is stuck in the door!']] as Line[],
    push: {
      strip: 'Push! 1, 2, 3!',
      button: 'Push!',
      /** Pippa counts each push; the squishy squeaks thinner. */
      count: ['One!', 'Two!', 'THREE!'],
      pop: 'POP!',
      after: [['pippa', 'Oh no! It is bouncing away!'], ['arianna', 'I will catch it!']] as Line[],
    },
    follow: {
      strip: 'Follow that squishy!',
      button: 'Follow it!',
      /** It waits for the car now and then. */
      wait: 'Boing! Boing!',
      pond: 'SPLASH!',
      /** Parked at the park: out of the car. */
      out: 'Get out!',
    },
    squeeze: {
      strip: 'Squeeze it!',
      button: 'Squeeze!',
      drink: 'It drank the pond!',
      /** Harper (and the ducks) under the rainbow, one line a squeeze. */
      harper: ['A rainbow!', 'Again! Again!', 'I am a wet duck!'],
      after: [['harper', 'Best rainbow EVER!'], ['arianna', 'Come on, squishy. Home time!']] as Line[],
    },
    home: {
      strip: 'Take it back to Pippa',
      hop: 'Hop on!',
      after: [['pippa', 'My squishy! You found it!'], ['pippa', 'Next time I order a SMALL.']] as Line[],
    },
  },
  showtell: {
    title: 'Show and Tell',
    keepsake: 'A gold star ribbon',
    call: 'Ms. Nora has news!',
    intro: [['nora', 'Tomorrow is show and tell!'], ['nora', 'Bring something special.'], ['arianna', 'I know just the thing!']] as Line[],
    pick: {
      strip: 'Pick what to show',
      ask: 'What should I bring?',
      /** The three choices (a big picture each). */
      names: { baxter: 'Baxter', squish: 'Squishies', racket: 'Racket + belt' } as Record<string, string>,
      picked: { baxter: 'Baxter! You are coming to school!', squish: 'All my squishies!', racket: 'My racket and my belt!' } as Record<string, string>,
    },
    breath: {
      strip: 'Take a big breath',
      button: 'Hold and breathe',
      full: 'Let go!',
      wobble: 'My knees are wobbly...',
      nora: 'Big breath, Ari. You can do it!',
      out: 'Phew!',
    },
    tell: {
      strip: 'Tell the class',
      /** Three picture cards to tap in order: each is one short line to read. */
      cards: {
        baxter: [['🐶', 'This is Baxter.'], ['🦴', 'He is my dog.'], ['💨', 'He runs SO fast!']],
        squish: [['🧸', 'These are my squishies.'], ['☁️', 'They are so soft.'], ['🤲', 'You can squeeze one!']],
        racket: [['🎾', 'This is my racket.'], ['🥋', 'This is my belt.'], ['💪', 'I play tennis AND jiu-jitsu!']],
      } as Record<string, [string, string][]>,
      next: 'Tap card',
      clap: 'Yay, Ari!',
      /** What happens after the clapping, by what she brought. */
      end: {
        baxter: [['nora', 'Wait... where is my sandwich?'], ['arianna', 'BAXTER!']],
        squish: [['maya', 'Squish!'], ['jo', 'SQUIIISH!']],
        racket: [['jo', 'So cool! High five?']],
      } as Record<string, Line[]>,
      burp: 'Burp!',
      five: 'High five!',
      after: [['nora', 'A gold star for Ari!'], ['arianna', 'I did it!']] as Line[],
    },
  },
  // ---------------------------------------------------------------- 21 the match against Gregory (src/places/tennis/match.ts)
  match: {
    title: 'The Big Match',
    keepsake: 'A shiny gold trophy',
    call: 'Go to the tennis club',
    /** On offer at the club. */
    help: 'Gregory wants to play!',
    /** The club's choice when no quest needs it: his match or Coach Theo's lesson. */
    choose: { match: 'Match!', matchSmall: 'with Gregory', lesson: 'Lesson', lessonSmall: 'Coach Theo' },
    intro: [['gregory', 'Want to play a REAL match?'], ['gregory', 'I will win!! I am SO fast!'], ['arianna', 'You are on!']] as Line[],
    play: {
      strip: 'Win the match!',
      say: [['theo', 'A match? Okay! First to five.'], ['theo', 'I am the umpire. Be nice!'], ['gregory', 'I am ALWAYS nice! And FAST!']] as Line[],
      /** A rematch starts with these instead. */
      again: [['theo', 'Rematch! First to five!'], ['gregory', 'This time I win! Maybe!']] as Line[],
    },
    vs: 'VS',
    you: 'Arianna',
    him: 'Gregory',
    /** Her serve, after a few seconds without a swipe. */
    serve: 'Your serve! Swipe up!',
    /** Gregory after a point he won (the fist pump). */
    won: ['YES! Gregory power!', 'Boom! Too fast!', 'Did you see that?!', 'I am a tennis rocket!', 'Whoo-hoo!'],
    /** Gregory after a point he lost (the big flop), and by what went wrong. */
    lost: ['I had it! I TOTALLY had it!', 'The sun was in my eyes!', 'Best of nine?', 'My racket has a hole!', 'Nooo! Good one!'],
    net: ['The net jumped!', 'Silly net!'],
    out: ['Oops! Too much power!', 'Byeee, ball!'],
    whiff: ['Where did it go?!', 'Swing and a... whoosh!'],
    fence: ['Over the fence! Wheee!', 'Oops! Bye bye, ball!'],
    /** Coach Theo after each point: "2 - 1, Arianna!" (the leader's name), "2 - 2!", then "Match point!". */
    matchPoint: 'Match point!',
    /** The end. */
    win: { big: 'You won!', theo: 'Match to Arianna!', greg: ['You are SO good!', 'My legs are jelly!'] },
    lose: { big: 'So close!', theo: 'Match to Gregory! Great game!', greg: ['That was SO fun!', 'You almost got me! Rematch?'] },
    card: { win: 'You won!', lose: 'So close!', rematch: 'Rematch!', done: 'Done' },
  },
};

/** Lines a replay starts with instead of the intro (the first time's intro would not make sense twice). */
export const REPLAY_INTRO: Partial<Record<string, Line[]>> = {
  shoe: [['babcia', 'Oh no! My shoe AGAIN!'], ['arianna', 'Baxter! Not again!']],
  cookies: [['dad', 'Oh no! My cookies AGAIN!'], ['arianna', 'I know who did it!']],
  socks: [['mom', 'The socks ran away again!'], ['arianna', 'Sock hunt time!']],
  pierogi: [['babcia', 'Pierogi day again!'], ['arianna', 'I know how! Let us go!']],
  snore: [['djadju', 'SNNNORRRK...'], ['babcia', 'Lunch again! Wake him, Ari!']],
  art: [['lilah', 'I made MORE art!'], ['arianna', 'Oh no! Not the wall again!']],
  ducks: [['kayla', 'The ducks are out again!'], ['arianna', 'Duck parade time!']],
  balls: [['theo', 'Oops! The balls rolled away again!'], ['arianna', 'I will find them!']],
  gi: [['mom', 'Pee-yoo! The gi bag AGAIN!'], ['arianna', 'Washing time!']],
  hamster: [['nora', 'Oh no! He got out AGAIN!'], ['arianna', 'Clue time!']],
  surprise: [['dad', 'Psst! Another party for Mom!'], ['dad', "Shh! It's a secret!"], ['arianna', 'Surprise time!']],
  bathrun: [['mom', 'Baxter! Bath time AGAIN!']],
  pancake: [['djadju', 'Pancakes again! To the moon!'], ['arianna', 'Not the ceiling!']],
  tooth: [['lilah', 'Another toof fell out!'], ['arianna', 'Tooth hunt time!']],
  snack: [['arianna', 'Grrrumble... again!']],
  photo: [['mom', 'One more nice photo.'], ['mom', 'Just ONE.']],
  kite: [['dad', 'Windy again! Kite time!'], ['dad', 'I will meet you there!']],
  ballbot: [['theo', 'Oh no! The robot again!'], ['arianna', 'Swing time!']],
  stripe: [['rafa', 'Ready for another board?'], ['arianna', 'Hi-YA!']],
  bigsquish: [['pippa', 'Oh no! It is stuck AGAIN!'], ['arianna', 'Push time!']],
  showtell: [['nora', 'Show and tell again tomorrow!'], ['arianna', 'Yay! I know what to bring!']],
  match: [['gregory', 'Rematch! Rematch!'], ['arianna', 'You are on!']],
};

/**
 * Professor Nibbles' clue cards (quest 9): three sets, one set a time through the quest, the next set the next time
 * it is played. Each card is a short reading question; the answer is where to look on the playground (`spot`, a
 * place src/places/school/quest.ts knows). Three big answer buttons; a wrong one fades and Ms. Nora says `hint`.
 */
export interface Clue { q: string; spot: string; choices: { spot: string; text: string; icon: string }[]; hint: string }
const C = {
  swing: { spot: 'swing', text: 'Swing', icon: '🌈' },
  slide: { spot: 'slide', text: 'Slide', icon: '🛝' },
  bench: { spot: 'bench', text: 'Bench', icon: '🪑' },
  ball: { spot: 'ball', text: 'Ball', icon: '⚽' },
  tree: { spot: 'tree', text: 'Tree', icon: '🌳' },
  sand: { spot: 'sand', text: 'Sandbox', icon: '🏖️' },
  bars: { spot: 'bars', text: 'Monkey bars', icon: '🐒' },
  hop: { spot: 'hop', text: 'Hopscotch', icon: '🔢' },
  goal: { spot: 'goal', text: 'Goal', icon: '🥅' },
};
export const HAMSTER_CLUES: Clue[][] = [
  [
    { q: 'He is under something that rhymes with WING.', spot: 'swing', choices: [C.swing, C.slide, C.bench], hint: 'Wing, sing... sw-ING!' },
    { q: 'He went where you go DOWN fast.', spot: 'slide', choices: [C.slide, C.swing, C.sand], hint: 'Wheee! Down you go!' },
    { q: 'He is by the thing that BOUNCES.', spot: 'ball', choices: [C.ball, C.bench, C.tree], hint: 'Boing, boing! It is round!' },
  ],
  [
    { q: 'He is where you SIT and rest.', spot: 'bench', choices: [C.bench, C.ball, C.slide], hint: 'Ahh! You sit on it.' },
    { q: 'He is digging in the SAND.', spot: 'sand', choices: [C.sand, C.swing, C.tree], hint: 'Where do you dig?' },
    { q: 'He is under the bars you HANG on.', spot: 'bars', choices: [C.bars, C.bench, C.ball], hint: 'Hang on with your hands!' },
  ],
  [
    { q: 'He is by the big green TREE.', spot: 'tree', choices: [C.tree, C.slide, C.ball], hint: 'It has lots of leaves!' },
    { q: 'He is on the squares you HOP on.', spot: 'hop', choices: [C.hop, C.sand, C.bench], hint: 'Hop, hop, hop! 1, 2, 3!' },
    { q: 'He is by the GOAL. Kick!', spot: 'goal', choices: [C.goal, C.swing, C.tree], hint: 'Where does the ball go in?' },
  ],
];

/**
 * Arianna's iPad (src/game/ipad, docs/IPAD.md): when a quest is offered its giver sends her a message, in their own
 * voice, and she answers with one big reply button. One short `msg` and one `reply` per quest; a quest without an entry
 * here gets a plain "Can you help me?" / "On my way!". `from` overrides who the message is from (her own idea).
 */
export const MSG: Record<string, { msg: string; reply: string; from?: Who; again?: { msg: string; reply: string } }> = {
  shoe: { msg: 'Come look at my shoe! Baxter did something!', reply: 'On my way!' },
  cookies: { msg: 'My cookies are GONE! Only crumbs!', reply: 'I will find them!' },
  socks: { msg: 'Where do all the socks go?!', reply: 'Sock hunt! Coming!' },
  pierogi: { msg: 'Ari! Come make pierogi with me!', reply: 'Yes! Coming!' },
  snore: { msg: 'Djadju is snoring SO loud. Help!', reply: 'On my way!' },
  art: { msg: 'Ari! I made ART! Come see!', reply: 'Uh oh... coming!' },
  ducks: { msg: 'The ducks walked out! Come to the park!', reply: 'Quack! On my way!' },
  balls: { msg: 'My tennis balls rolled away! Help!', reply: 'I will get them!' },
  gi: { msg: 'Your gi bag... sniff... come here!', reply: 'Pee-yoo! Coming!' },
  hamster: { msg: 'Professor Nibbles got out of his cage!', reply: 'I will find him!' },
  surprise: { msg: "Psst! It is Mom's birthday. Shh!", reply: 'Secret! Coming!' },
  bathrun: { msg: 'Bath time for Baxter! Where is he?', reply: 'On my way!' },
  pancake: { msg: 'Want to flip pancakes with me?', reply: 'Yes! Pancakes!' },
  tooth: { msg: 'My tooth fell out! Help me hide it!', reply: 'Tooth fairy time!' },
  snack: { msg: 'Psst... ice cream in the freezer...', reply: 'Shh! Sneak time!', from: 'arianna' },
  photo: { msg: 'Family photo time! Everybody smile!', reply: 'Cheese! Coming!' },
  kite: { msg: 'Windy day! Let us fly a kite!', reply: 'Yay! Kite time!' },
  ballbot: { msg: 'My ball robot went silly! Come help!', reply: 'On my way, Coach!' },
  stripe: { msg: 'Ready for a new stripe? Come to the gym!', reply: 'Hi-ya! Coming!' },
  bigsquish: { msg: 'A GIANT squishy is stuck in my door!', reply: 'Squish! Coming!' },
  showtell: { msg: 'Show and Tell is soon! Pick something!', reply: 'I know what!' },
  // (`again`: the message when it comes back as a replay)
  match: { msg: 'Want to play a REAL match? I will win!!', reply: 'You are on!', again: { msg: 'Rematch?', reply: 'You are on!' } },
};

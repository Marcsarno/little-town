// The quests of docs/QUESTS.md section 3 and "The next ten quests". A quest with no steps yet is not built: it is skipped when
// the next quest is chosen (so the order goes on with the next built one) and never offered as a replay.
// Words live in text.ts; this file says what happens.
import { matchRecord } from '../../places/tennis/progress';
import { TEXT } from './text';
import type { QuestDef } from './types';

const T = TEXT;

export const QUESTS: QuestDef[] = [
  {
    // the opening quest (the user, Dec 20: "Have this be the opening quest. I want Arianna to see and test it
    // first"): the whole from-scratch session with Babcia (docs/PIEROGI.md), then Djadju tastes them. First in
    // the list, so a new game and an old save alike offer it next.
    id: 'pierogi', n: 0, title: T.pierogi.title, giver: 'babcia', stars: 3, bubbles: 6, keepsake: 'keep_pierogi', keepName: T.pierogi.keepsake, keepIcon: '🥟',
    cast: ['djadju', 'babcia'],
    intro: T.pierogi.intro,
    steps: [
      // a quest-only station at the kitchen sink (wash-kitchen.ts)
      { id: 'wash', kind: 'station', station: 'kwash', button: T.pierogi.wash.button, icon: '🧼', strip: T.pierogi.wash.strip, say: T.pierogi.wash.say },
      { id: 'cook', kind: 'station', station: 'pierogi', button: T.pierogi.cook.button, icon: '🥟', strip: T.pierogi.cook.strip, say: T.pierogi.cook.say },
      { id: 'give', kind: 'give', to: { person: 'djadju' }, carry: 'pierogi_plate', icon: '👴', strip: T.pierogi.give.strip, after: T.pierogi.give.after },
    ],
  },
  {
    id: 'shoe', n: 1, title: T.shoe.title, giver: 'babcia', stars: 3, bubbles: 6, keepsake: 'keep_shoe', keepName: T.shoe.keepsake, keepIcon: '👟',
    // Babcia's shoe: the grandparents come over for it
    cast: ['djadju', 'babcia'],
    intro: T.shoe.intro,
    steps: [
      // she carries the stinky shoe out to the yard; everyone she passes reacts (home.ts doStink)
      { id: 'outside', kind: 'custom', custom: 'outside', carry: 'shoe_stinky', icon: '🦨', strip: T.shoe.outside.strip, after: T.shoe.outside.after },
      // the bin by the yard fence: the lid flips, flies cheer (home.ts doBin)
      { id: 'bin', kind: 'custom', custom: 'bin', carry: 'shoe_stinky', icon: '🗑️', strip: T.shoe.bin.strip, after: T.shoe.bin.after },
      // a quest-only station at the bathroom sink (src/game/quests/wash.ts)
      { id: 'wash', kind: 'station', station: 'wash', button: T.shoe.wash.button, icon: '🧼', strip: T.shoe.wash.strip, after: T.shoe.wash.after },
      // the shoe store place (src/places/shoe_store/quest.ts): three silly pairs, then the box
      { id: 'store', kind: 'custom', custom: 'shoes', where: 'shoe_store', icon: '👟', strip: T.shoe.store.strip, after: T.shoe.store.after },
      { id: 'give', kind: 'give', to: { person: 'babcia' }, carry: 'shoe_box', custom: 'shoes_on', icon: '👵', strip: T.shoe.give.strip, after: T.shoe.give.after },
    ],
  },
  {
    id: 'cookies', n: 2, title: T.cookies.title, giver: 'dad', stars: 2, bubbles: 5, keepsake: 'keep_cookie', keepName: T.cookies.keepsake, keepIcon: '🍪',
    intro: T.cookies.intro,
    steps: [
      { id: 'crumbs', kind: 'custom', custom: 'crumbs', icon: '🍪', strip: T.cookies.crumbs.strip, after: T.cookies.crumbs.after },
      { id: 'thief', kind: 'custom', custom: 'thief', to: { person: 'gumdrop' }, icon: '🔍', strip: T.cookies.thief.strip, after: T.cookies.thief.after },
      { id: 'bake', kind: 'station', station: 'cook', variant: 'cookies', button: T.cookies.bake.button, icon: '🍪', strip: T.cookies.bake.strip, after: T.cookies.bake.after },
      { id: 'give', kind: 'give', to: { person: 'dad' }, carry: 'cookie', custom: 'cookie_burp', icon: '👨', strip: T.cookies.give.strip, after: T.cookies.give.after },
    ],
  },
  {
    id: 'socks', n: 3, title: T.socks.title, giver: 'mom', stars: 2, bubbles: 5, keepsake: 'keep_sock', keepName: T.socks.keepsake, keepIcon: '🧦',
    intro: T.socks.intro,
    steps: [
      { id: 'find', kind: 'find', find: 'socks', count: 5, icon: '🧦', strip: T.socks.find.strip },
      { id: 'give', kind: 'give', to: { person: 'mom' }, carry: 'sock_pile', custom: 'sock_hat', icon: '👩', strip: T.socks.give.strip, after: T.socks.give.after },
    ],
  },
  {
    id: 'snore', n: 4, title: T.snore.title, giver: 'babcia', stars: 2, bubbles: 5, keepsake: 'keep_pillow', keepName: T.snore.keepsake, keepIcon: '💤',
    cast: ['djadju', 'babcia'],
    intro: T.snore.intro,
    steps: [
      { id: 'piano', kind: 'station', station: 'piano', icon: '🎹', strip: T.snore.piano.strip, after: T.snore.piano.after },
      { id: 'baxter', kind: 'act', to: { person: 'djadju' }, radius: 1.9, custom: 'lick', button: T.snore.baxter.button, icon: '🐶', strip: T.snore.baxter.strip, after: T.snore.baxter.after },
      // the pierogi from the opening quest, cooked: only the stove part of the session
      { id: 'cook', kind: 'station', station: 'pierogi', variant: 'stove', button: T.snore.cook.button, icon: '🥟', strip: T.snore.cook.strip, say: T.snore.cook.say },
      { id: 'give', kind: 'give', to: { person: 'djadju' }, carry: 'pierogi_plate', custom: 'wake', icon: '👴', strip: T.snore.give.strip, after: T.snore.give.after },
    ],
  },
  {
    id: 'art', n: 5, title: T.art.title, giver: 'lilah', stars: 3, bubbles: 5, keepsake: 'keep_frame', keepName: T.art.keepsake, keepIcon: '🖼️',
    intro: T.art.intro,
    steps: [
      // a quest-only station (src/game/quests/scrub.ts): the scribbles wipe off stroke by stroke
      { id: 'scrub', kind: 'station', station: 'scrub', button: T.art.scrub.button, icon: '🧽', strip: T.art.scrub.strip, after: T.art.scrub.after },
      { id: 'bath', kind: 'station', station: 'bath', variant: 'rainbow', button: T.art.bath.button, icon: '🛁', strip: T.art.bath.strip, after: T.art.bath.after },
      { id: 'frame', kind: 'custom', custom: 'frame', to: { person: 'lilah' }, button: T.art.frame.button, icon: '🖼️', strip: T.art.frame.strip, after: T.art.frame.after },
      { id: 'mom', kind: 'custom', custom: 'mom_art', icon: '👩', strip: T.art.mom.strip },
    ],
  },
  {
    // all in the town (src/places/town/quest.ts): Kayla waits by the north road with four ducks
    id: 'ducks', n: 6, title: T.ducks.title, giver: 'kayla', giverAt: 'town', call: T.ducks.call, callIcon: '🦆',
    stars: 3, bubbles: 6, keepsake: 'keep_duck', keepName: T.ducks.keepsake, keepIcon: '🦆',
    intro: T.ducks.intro,
    steps: [
      { id: 'honk', kind: 'act', where: 'town', custom: 'honk', button: T.ducks.honk.button, icon: '📯', strip: T.ducks.honk.strip, after: T.ducks.honk.after },
      { id: 'lead', kind: 'lead', where: 'town', icon: '🦆', strip: T.ducks.lead.strip },
      { id: 'splash', kind: 'custom', custom: 'splash', where: 'town', icon: '💦', strip: T.ducks.splash.strip, after: T.ducks.splash.after },
    ],
  },
  {
    // Coach Theo gives it at the tennis club; the balls are out in the town; the basket is back at the club
    id: 'balls', n: 7, title: T.balls.title, giver: 'theo', giverAt: 'tennis', call: T.balls.call, callIcon: '🎾',
    stars: 3, bubbles: 6, keepsake: 'keep_ball', keepName: T.balls.keepsake, keepIcon: '🎾',
    intro: T.balls.intro,
    steps: [
      { id: 'find', kind: 'collect', where: 'town', find: 'balls', count: 6, icon: '🎾', strip: T.balls.find.strip, after: T.balls.find.all },
      { id: 'hit', kind: 'custom', custom: 'basket', where: 'tennis', count: 6, icon: '🧺', strip: T.balls.hit.strip, after: T.balls.hit.after },
    ],
  },
  {
    // quest 21: Gregory, her tennis friend, wants a real match (src/places/tennis/match.ts, quest.ts). Offered right after
    // Coach Theo's balls quest (the order of this list); a win puts the trophy on the shelf, a first loss gives less
    // and the trophy waits for her first win (a rematch from the card, or the replays later)
    id: 'match', n: 21, title: T.match.title, giver: 'gregory', giverAt: 'tennis', call: T.match.call, callIcon: '🎾',
    stars: 3, bubbles: 7, keepsake: 'keep_trophy', keepName: T.match.keepsake, keepIcon: '🏆',
    intro: T.match.intro,
    steps: [
      // CAM walk-on, slow motion on match point's last hit, the winner shot; the high five at the net
      { id: 'play', kind: 'custom', custom: 'match', where: 'tennis', icon: '🎾', strip: T.match.play.strip, say: T.match.play.say },
    ],
    reward: (base, { owned }) => {
      const won = matchRecord().last === 'won';
      if (won && !owned) return { stars: 3, bubbles: 7, keepsake: 'keep_trophy', replay: base.replay };
      if (!won && !base.replay) return { stars: 2, bubbles: 4, keepsake: null, replay: false };
      return { ...base, keepsake: null };
    },
  },
  {
    // Mom's stinky gi bag: the washer and the clothesline on the yard side (home.ts), Baxter's belt chase in the yard,
    // then the jiu-jitsu gym, where Coach Rafa sniffs it before the class (src/places/dojo/quest.ts)
    id: 'gi', n: 8, title: T.gi.title, giver: 'mom', stars: 3, bubbles: 6, keepsake: 'keep_soap', keepName: T.gi.keepsake, keepIcon: '🧼',
    intro: T.gi.intro,
    steps: [
      // a quest-only station by the yard wall (src/game/quests/gi.ts): the gi in, the soap, the spin, the bubbles
      { id: 'wash', kind: 'station', station: 'washer', button: T.gi.wash.button, carry: 'gi_folded', icon: '🫧', strip: T.gi.wash.strip, after: T.gi.wash.after },
      // the clothesline in the yard: three pegs (another quest-only station, gi.ts)
      { id: 'hang', kind: 'station', station: 'hang', button: T.gi.hang.button, carry: 'gi_folded', icon: '👕', strip: T.gi.hang.strip, after: T.gi.hang.after },
      // Baxter runs off with the belt: tag in the yard, he dodges three times, slower each time, then flops (home.ts)
      { id: 'catch', kind: 'custom', custom: 'catch', icon: '🐶', strip: T.gi.catch.strip, after: T.gi.catch.after },
      { id: 'dojo', kind: 'custom', custom: 'fresh', where: 'dojo', icon: '🥋', strip: T.gi.dojo.strip, after: T.gi.dojo.after },
    ],
  },
  {
    // all at school (src/places/school/quest.ts), before the lesson: the class waits while she finds him
    id: 'hamster', n: 9, title: T.hamster.title, giver: 'nora', giverAt: 'school', call: T.hamster.call, callIcon: '🐹',
    stars: 3, bubbles: 6, keepsake: 'keep_hamster', keepName: T.hamster.keepsake, keepIcon: '🐹',
    intro: T.hamster.intro,
    steps: [
      { id: 'pencils', kind: 'custom', custom: 'pencils', where: 'school', count: 4, icon: '✏️', strip: T.hamster.pencils.strip, after: T.hamster.pencils.after },
      { id: 'clues', kind: 'custom', custom: 'clues', where: 'school', count: 3, icon: '🔎', strip: T.hamster.clue.strip },
      { id: 'carrot', kind: 'act', custom: 'carrot', where: 'school', button: T.hamster.carrot.button, icon: '🥕', strip: T.hamster.carrot.strip, after: T.hamster.carrot.after },
      { id: 'cage', kind: 'custom', custom: 'cage', where: 'school', button: T.hamster.cage.button, icon: '🐹', strip: T.hamster.cage.strip, after: T.hamster.cage.after },
    ],
  },
  {
    id: 'surprise', n: 10, title: T.surprise.title, giver: 'dad', stars: 3, bubbles: 8, keepsake: 'keep_hat', keepName: T.surprise.keepsake, keepIcon: '🥳',
    // everyone pops up at the end: the grandparents come over for it
    cast: ['djadju', 'babcia'],
    intro: T.surprise.intro,
    steps: [
      // in the squishy shop: Pippa offers three wrapped presents (src/places/squishy_shop/quest.ts)
      { id: 'present', kind: 'custom', custom: 'present', where: 'squishy_shop', icon: '🎁', strip: T.surprise.present.strip, after: T.surprise.present.after },
      { id: 'cake', kind: 'station', station: 'cook', variant: 'cake', button: T.surprise.cake.button, icon: '🎂', strip: T.surprise.cake.strip, after: T.surprise.cake.after },
      { id: 'balloons', kind: 'custom', custom: 'balloons', count: 3, icon: '🎈', strip: T.surprise.balloons.strip },
      { id: 'party', kind: 'act', to: { person: 'mom' }, radius: 2.0, custom: 'party', button: T.surprise.party.button, icon: '🎉', strip: T.surprise.party.strip, after: T.surprise.party.after },
    ],
  },
  // ---------------------------------------------------------------- quests 11 to 20 (docs/QUESTS.md "The next ten")
  // The home ones (11, 12, 13, 19, 20) are built in home2.ts with the quest camera kit (camkit.ts); 14, 15, 18 are
  // the town's and the places' (below, after 20); 16 and 17 come last (built after the others).
  {
    id: 'bathrun', n: 11, title: T.bathrun.title, giver: 'mom', stars: 3, bubbles: 6, keepsake: 'keep_duckie', keepName: T.bathrun.keepsake, keepIcon: '🦆',
    intro: T.bathrun.intro,
    steps: [
      // he hides three times (the bed curtain, the laundry basket, the play tent); a peek each (home2.ts)
      { id: 'find', kind: 'custom', custom: 'bath_hide', count: 3, icon: '🐶', strip: T.bathrun.find.strip },
      // stiff as a plank in her arms; Lilah and Dad salute him on the way
      { id: 'carry', kind: 'custom', custom: 'bath_carry', icon: '🛁', strip: T.bathrun.carry.strip },
      { id: 'scrub', kind: 'station', station: 'bath', variant: 'bathrun', button: T.bathrun.scrub.button, icon: '🧽', strip: T.bathrun.scrub.strip },
      // CAM slowmo + orbit: the big wet-dog shake
      { id: 'shake', kind: 'custom', custom: 'bath_shake', icon: '💦', strip: T.bathrun.shake.strip, after: T.bathrun.shake.after },
      // a quest-only station on the bathroom floor (stations2.ts): towel rub, out comes a puffball
      { id: 'dry', kind: 'station', station: 'towel', button: T.bathrun.dry.button, icon: '🧺', strip: T.bathrun.dry.strip, after: T.bathrun.dry.after },
    ],
  },
  {
    id: 'pancake', n: 12, title: T.pancake.title, giver: 'djadju', stars: 3, bubbles: 6, keepsake: 'keep_pancake', keepName: T.pancake.keepsake, keepIcon: '🥞',
    cast: ['djadju', 'babcia'],
    intro: T.pancake.intro,
    steps: [
      { id: 'mix', kind: 'station', station: 'batter', button: T.pancake.mix.button, icon: '🥣', strip: T.pancake.mix.strip },
      { id: 'flip', kind: 'station', station: 'griddle', button: T.pancake.flip.button, icon: '🍳', strip: T.pancake.flip.strip },
      // CAM crane + slowmo: the third flip sticks to the ceiling
      { id: 'stuck', kind: 'custom', custom: 'pan_stuck', icon: '😮', strip: T.pancake.stuck.strip, after: T.pancake.stuck.after },
      { id: 'down', kind: 'custom', custom: 'pan_poke', icon: '🧹', strip: T.pancake.down.strip, after: T.pancake.down.after },
      { id: 'eat', kind: 'custom', custom: 'pan_eat', icon: '🥞', strip: T.pancake.eat.strip, after: T.pancake.eat.after },
    ],
  },
  {
    id: 'tooth', n: 13, title: T.tooth.title, giver: 'lilah', stars: 3, bubbles: 6, keepsake: 'keep_tooth', keepName: T.tooth.keepsake, keepIcon: '🦷',
    intro: T.tooth.intro,
    steps: [
      { id: 'find', kind: 'custom', custom: 'tooth_find', count: 3, icon: '🦷', strip: T.tooth.find.strip },
      { id: 'box', kind: 'custom', custom: 'tooth_box', icon: '📦', strip: T.tooth.box.strip, after: T.tooth.box.after },
      // night falls; tiptoe to her pillow
      { id: 'sneak', kind: 'custom', custom: 'tooth_sneak', icon: '🌙', strip: T.tooth.sneak.strip },
      // CAM dolly along the moonbeam: Gumdrop the tooth fairy; then morning
      { id: 'fairy', kind: 'custom', custom: 'tooth_fairy', icon: '✨', strip: T.tooth.fairy.strip, after: T.tooth.morning },
    ],
  },
  {
    // her own tummy gives it: the "!" over her head
    id: 'snack', n: 19, title: T.snack.title, giver: 'arianna', stars: 2, bubbles: 5, keepsake: 'keep_spoon', keepName: T.snack.keepsake, keepIcon: '🥄',
    cast: ['djadju', 'babcia'],
    intro: T.snack.intro,
    steps: [
      { id: 'sneak', kind: 'custom', custom: 'snack_sneak', icon: '🌙', strip: T.snack.sneak.strip },
      { id: 'freezer', kind: 'custom', custom: 'snack_freezer', icon: '🧊', strip: T.snack.freezer.strip },
      // CAM pullback: everyone on the kitchen floor in the freezer light
      { id: 'share', kind: 'custom', custom: 'snack_share', icon: '🍦', strip: T.snack.share.strip, after: T.snack.share.after },
    ],
  },
  {
    id: 'photo', n: 20, title: T.photo.title, giver: 'mom', stars: 4, bubbles: 8, keepsake: 'keep_photo', keepName: T.photo.keepsake, keepIcon: '🖼️',
    cast: ['djadju', 'babcia'],
    intro: T.photo.intro,
    steps: [
      { id: 'gather', kind: 'custom', custom: 'photo_gather', count: 5, icon: '📸', strip: T.photo.gather.strip },
      // CAM dolly to the tripod's view
      { id: 'sofa', kind: 'custom', custom: 'photo_sofa', icon: '🛋️', strip: T.photo.sofa.strip },
      { id: 'cheese', kind: 'custom', custom: 'photo_cheese', icon: '📸', strip: T.photo.cheese.strip },   // (its lines are said in the step: the wall shot follows them)
    ],
  },
  // ---------------------------------------------------------------- 14, 15, 18: away from home (docs/QUESTS_CODE.md "Quests 14, 15, 18")
  {
    // Dad at home; then the park in the town on foot (src/places/town/kite.ts)
    id: 'kite', n: 14, title: T.kite.title, giver: 'dad', stars: 3, bubbles: 6, keepsake: 'keep_kite', keepName: T.kite.keepsake, keepIcon: '🪁',
    intro: T.kite.intro,
    steps: [
      // drive to the park and get out: Dad waits there with the kite
      { id: 'drive', kind: 'custom', custom: 'kite_drive', where: 'town', icon: '🚗', strip: T.kite.drive.strip },
      // hold "Run!": she runs, the kite climbs (CAM crane), then a gust puts it in the big tree
      { id: 'run', kind: 'custom', custom: 'kite_run', where: 'town', button: T.kite.run.button, icon: '🪁', strip: T.kite.run.strip },
      { id: 'tree', kind: 'custom', custom: 'kite_tree', where: 'town', button: T.kite.tree.button, icon: '🌳', strip: T.kite.tree.strip },
      { id: 'clouds', kind: 'custom', custom: 'kite_clouds', where: 'town', count: 5, icon: '☁️', strip: T.kite.clouds.strip, after: T.kite.clouds.after },
    ],
  },
  {
    // Coach Theo behind the bench with a bucket on his head; the ball robot (src/places/tennis/quest.ts)
    id: 'ballbot', n: 15, title: T.ballbot.title, giver: 'theo', giverAt: 'tennis', call: T.ballbot.call, callIcon: '🎾',
    stars: 3, bubbles: 7, keepsake: 'keep_robot', keepName: T.ballbot.keepsake, keepIcon: '🤖',
    intro: T.ballbot.intro,
    steps: [
      { id: 'hit', kind: 'custom', custom: 'bot_hit', where: 'tennis', count: 6, icon: '🎾', strip: T.ballbot.hit.strip },
      // CAM slowmo + dolly on the winning ball
      { id: 'button', kind: 'custom', custom: 'bot_button', where: 'tennis', icon: '🔴', strip: T.ballbot.button.strip, say: T.ballbot.button.say, after: T.ballbot.button.after },
      { id: 'five', kind: 'custom', custom: 'bot_five', where: 'tennis', button: T.ballbot.five.button, icon: '✋', strip: T.ballbot.five.strip, after: T.ballbot.five.after },
    ],
  },
  {
    // Coach Rafa at the gym: three combos of the pad game, the board, the bow (src/places/dojo/quest.ts)
    id: 'stripe', n: 18, title: T.stripe.title, giver: 'rafa', giverAt: 'dojo', call: T.stripe.call, callIcon: '🥋',
    stars: 4, bubbles: 7, keepsake: 'keep_board', keepName: T.stripe.keepsake, keepIcon: '🪵',
    intro: T.stripe.intro,
    steps: [
      { id: 'combos', kind: 'custom', custom: 'stripe_combos', where: 'dojo', count: 3, icon: '🥊', strip: T.stripe.combos.strip, after: T.stripe.combos.after },
      // CAM slowmo + low orbit on her front kick through the board
      { id: 'board', kind: 'custom', custom: 'stripe_board', where: 'dojo', button: T.stripe.board.button, icon: '🪵', strip: T.stripe.board.strip, after: T.stripe.board.after },
      { id: 'bow', kind: 'custom', custom: 'stripe_bow', where: 'dojo', button: T.stripe.bow.button, icon: '🙇', strip: T.stripe.bow.strip, after: T.stripe.bow.after },
    ],
  },
  // ---------------------------------------------------------------- 16, 17 (docs/QUESTS_CODE.md "Quests 16 and 17"), built last
  {
    // Pippa waits at her shop's door in the town with the giant squishy stuck in it; the town and the park
    // (src/places/town/bigsquish.ts)
    id: 'bigsquish', n: 16, title: T.bigsquish.title, giver: 'pippa', giverAt: 'town', call: T.bigsquish.call, callIcon: '🧸',
    stars: 3, bubbles: 8, keepsake: 'keep_squish', keepName: T.bigsquish.keepsake, keepIcon: '🧸',
    intro: T.bigsquish.intro,
    steps: [
      // three pushes on Pippa's count; CAM slowmo: pop! it shoots out and bounces away
      { id: 'push', kind: 'custom', custom: 'bs_push', where: 'town', count: 3, button: T.bigsquish.push.button, icon: '👐', strip: T.bigsquish.push.strip, after: T.bigsquish.push.after },
      // it bounces ahead to the park (CAM dolly: a low chase on the long straight) and into the pond
      { id: 'follow', kind: 'custom', custom: 'bs_follow', where: 'town', button: T.bigsquish.follow.button, icon: '🏎️', strip: T.bigsquish.follow.strip },
      // three squeezes: rainbows over Harper and the ducks (CAM slowmo + orbit on the last)
      { id: 'squeeze', kind: 'custom', custom: 'bs_squeeze', where: 'town', count: 3, button: T.bigsquish.squeeze.button, icon: '🌈', strip: T.bigsquish.squeeze.strip, after: T.bigsquish.squeeze.after },
      // on the car's roof back to Pippa
      { id: 'home', kind: 'custom', custom: 'bs_home', where: 'town', icon: '🚗', strip: T.bigsquish.home.strip, after: T.bigsquish.home.after },
    ],
  },
  {
    // Ms. Nora tells her at school; she picks what to bring at home; then the class (src/places/school/quest.ts, home2.ts)
    id: 'showtell', n: 17, title: T.showtell.title, giver: 'nora', giverAt: 'school', call: T.showtell.call, callIcon: '⭐',
    stars: 3, bubbles: 6, keepsake: 'keep_ribbon', keepName: T.showtell.keepsake, keepIcon: '🎀',
    intro: T.showtell.intro,
    steps: [
      { id: 'pick', kind: 'custom', custom: 'show_pick', icon: '🎒', strip: T.showtell.pick.strip },
      // CAM dolly from the back of the class to her at the front (her knees wobble); hold the button to breathe
      { id: 'breath', kind: 'custom', custom: 'show_breath', where: 'school', button: T.showtell.breath.button, icon: '🎈', strip: T.showtell.breath.strip },
      // three picture cards in order; the class claps (CAM pullback); then what she brought does its thing
      { id: 'tell', kind: 'custom', custom: 'show_tell', where: 'school', count: 3, icon: '🃏', strip: T.showtell.tell.strip, after: T.showtell.tell.after },
    ],
  },
];

export const questById = (id: string) => QUESTS.find((q) => q.id === id) ?? null;

/** Built quests (with steps), in order. */
export const builtQuests = () => QUESTS.filter((q) => q.steps.length > 0);

/** Replay reward (docs/QUESTS.md section 2). */
export const REPLAY = { stars: 1, bubbles: 2 };

/** Keepsake cubby on the white cubby shelf (house `squishy_slot_NN`): quest n -> slot. The top row first. */
export const KEEPSAKE_SLOT: Record<string, number> = {
  keep_shoe: 18, keep_cookie: 19, keep_sock: 20, keep_pierogi: 21, keep_frame: 22, keep_duck: 23,
  keep_ball: 13, keep_soap: 14, keep_hamster: 15, keep_hat: 16,
  // quest 0 (pierogi) has the smiling pierogi (21); Djadju's Snore (quest 4) has his pillow
  keep_pillow: 17,
  // quests 11 to 20: the second shelf (shelf.ts), slots 24..47, its top row first
  keep_duckie: 42, keep_pancake: 43, keep_tooth: 44, keep_kite: 45, keep_robot: 46, keep_squish: 47,
  keep_ribbon: 37, keep_board: 38, keep_spoon: 39, keep_photo: 40,
  // quest 21
  keep_trophy: 41,
};

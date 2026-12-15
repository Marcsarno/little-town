# Audio plan: music from Suno, real sound effects, and a way to listen (Dec 15, 2026)

The father asked: "How good are your sound effects and music? That's a huge part of a good game. Can you do some
planning around that? I have suno if needed."

## Where the sound is today (honest)

- Everything is made by code with the browser's synthesizer (`docs/SOUND.md`). There is not one audio file.
- Music: ten short tunes, one per place, played by synthetic music box, marimba and ukulele-like tones. It is in
  tune, it changes with the place and it ducks under effects. It sounds like a toy music box, not like a game
  soundtrack.
- Effects: about twenty synthetic sounds (`pop`, `sparkle`, `ding`, `whoosh`, `bark`, `squeak`, `splash`...), reused
  everywhere: `pop` alone is used 86 times. Baxter's bark is a synthesized blip. The ten quests, the shoe store and
  the new strikes mostly reuse the same pops and sparkles.
- Nobody has judged it by ear. The builders cannot hear; the test only measures loudness and frequency balance.
- Verdict: it works and it is never silent, but it is the weakest part of the game next to the art.

## The plan in three parts

### 1. Music: real tracks from Suno, the code tunes stay as the fallback

- One instrumental track per place, all in one family sound so the game feels like one world: ukulele, glockenspiel,
  marimba, soft upright bass, light hand percussion, whistling or humming as the "voice". Warm, small, cozy.
- One sung theme song for the title screen with her name in it (optional, but she will love it).
- Each track 1:30 to 2:30 long. The game cross-fades the end into the start, so a clean ending is not needed.
- Files are MP3, placed in `little-town/public/audio/music/` with the names below. The game loads a track only when
  she enters that place; until it is ready (and whenever a file is missing) the code tune plays as now.
- How to hand them over: upload the MP3s in the chat, or drop them in a Dropbox folder and say its name.

### 2. Sound effects: recorded sounds for the things that matter, in three groups

- **Group A, the family's own sounds (the special part).** Recorded on a phone, a second or two each:
  Baxter's real bark, pant, whine and snore; Arianna saying "Yay!", "Pee-yoo!", "Hi-ya!", a giggle and "Woo-hoo!";
  Lilah's giggle; a "Good morning!" from Mom or Dad. Rough recordings are fine; they get trimmed and levelled.
- **Group B, free recorded packs (public-domain, CC0).** Footsteps on wood, grass and tile; door; water running and
  splashing; tooth brushing; washing machine; car engine hum, horn, door; punch and kick thuds on a bag; tennis hit
  and bounce; duck quacks; fly buzz; hamster squeak; squishy squish; paper and box opening; confetti.
- **Group C, stay synthesized** (they already work as game sounds): button taps, the shimmer twinkle, stars and
  bubbles being counted, the reward fanfare.
- Suno is for songs; it is not a dependable way to make short effects. Do not plan on it for these.

### 3. A sound board so a person can judge it

- A page like the character viewer: every tune and every effect with a play button, grouped by place, with the name
  the game uses. The father (and Arianna) listen and say which ones are wrong. That replaces "nobody has heard it".
- Built before the effects are swapped, so old and new can be compared.

## Order of work and who does it

1. The father makes the Suno tracks from the prompts below, at his own pace. Nothing waits on them.
2. Sound board page (a Sonnet helper; mechanical).
3. File-music player in `src/core/music.ts` with cross-fade, per-place loading and the code-tune fallback (Sonnet).
4. Effects group B fetched, trimmed, wired; one sound per action instead of the shared `pop` (Sonnet, from a list
   the director writes: action, sound, where it is played).
5. Group A wired when the family's recordings arrive.
6. The father listens on his phone; one round of volume and choice fixes.

## Suno prompts

In Suno choose **Custom**. For every track except the theme song switch on **Instrumental** and paste only the
Style text. No artist names are used. Make two or three versions of each and keep the one you like.

| File | Place | Style text |
|---|---|---|
| `home_day.mp3` | Home, daytime | Cozy children's game soundtrack, 84 bpm, warm ukulele and glockenspiel melody, soft upright bass, brushed shaker, gentle whistling, sunny morning at home, playful and calm, simple catchy tune, no drums kit, instrumental |
| `home_night.mp3` | Home, evening | Gentle lullaby for a children's game, 60 bpm, music box and soft felt piano, warm pad, slow rocking 6/8, sleepy, tender, very quiet, instrumental |
| `town_drive.mp3` | Driving in town | Bouncy happy children's game driving music, 108 bpm, ukulele strum, marimba melody, plucked upright bass, hand claps and light kick, cheerful whistling hook, little toy car adventure, instrumental |
| `park.mp3` | The park | Light acoustic children's game music, 92 bpm, fingerpicked ukulele, soft marimba, recorder melody, airy and open, playing outside on a sunny day, relaxed, instrumental |
| `school.mp3` | School lesson | Bright curious children's game music, 96 bpm, pizzicato strings, marimba and glockenspiel, woodblock tick, clever and tidy, thinking and learning, light, instrumental |
| `recess.mp3` | Recess | Energetic playful children's game music, 116 bpm, ukulele, toy piano, marimba, hand claps, shaker, running and laughing on a playground, instrumental |
| `squishy_shop.mp3` | Squishy shop | Bubbly cute kawaii shop music, 104 bpm, toy piano and soft synth plucks, bubble pop percussion, bouncy bass, sweet and squishy, pastel candy store, instrumental |
| `shoe_store.mp3` | Shoe store | Silly comedy boutique music for a children's game, 100 bpm, tuba oom-pah, clarinet and muted trumpet melody, pizzicato strings, slide whistle accents, trying on funny shoes, instrumental |
| `tennis.mp3` | Tennis club | Light sporty children's game music, 104 bpm, clean muted guitar, marimba, soft kick and rim click, bright and breezy, sparse so sound effects are clear, instrumental |
| `dojo.mp3` | Jiu-jitsu gym, calm | Calm focused martial arts class music for a children's game, 76 bpm, koto and bamboo flute, soft taiko, wood block, respectful and warm, not scary, instrumental |
| `dojo_combo.mp3` | Bag combos | Upbeat martial arts training music for a children's game, 120 bpm, taiko drums, koto riff, shamisen plucks, claps on the beat, energetic and fun, clear steady pulse for rhythm tapping, instrumental |
| `quest_sneaky.mp3` | Funny quest moments | Sneaky comedy cartoon music, 96 bpm, tiptoe pizzicato strings, bassoon, muted trombone wah, light xylophone, mischievous puppy, playful not spooky, instrumental |

### The theme song (title screen): "Little Town" (file: `theme.mp3`)

**Style**

Cozy children's show theme song, 100 bpm, ukulele, glockenspiel, hand claps, upright bass, warm friendly female
vocal with a kids' choir on the chorus, sunny, short and catchy

**Lyrics**

[Verse]
Good morning sun, good morning street
Baxter's wagging at my feet
A little car, a little key
A whole wide town for you and me

[Chorus]
In Little Town, Little Town
Arianna's on her way
Little Town, Little Town
What will we do today?

[Verse]
Squishies, kicks and tennis balls
Ducks that waddle, school that calls
Babcia's shoe, oh what a smell
Baxter did it, don't you tell

[Chorus]
In Little Town, Little Town
Arianna's on her way
Little Town, Little Town
What will we do today?

[Outro]
(Woof!)

## Open questions for the father

- Does Suno say "Arianna" the way the family does? If not, spell it the way it sounds in the lyrics box.
- Group A recordings: yes or no, and which voices?
- Christmas: the code music quotes four carols at home in December. Keep that as is, or ask Suno for a cozy
  instrumental carol medley in the same family sound (`home_xmas.mp3`)?

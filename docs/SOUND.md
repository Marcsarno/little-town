# Sound: music, ambience and the sound switch

All of it is made in code with the Web Audio API: no audio files, nothing downloaded.
Sound effects (`src/core/audio.ts`: `pop`, `sparkle`, `jingle`, ...) are unchanged and still sound the same;
the music sits on its own bus below them.

## Files

| File | What it does |
|---|---|
| `src/core/audio.ts` | the effects synth (as before) + the master chain + the sound setting + first-touch unlock; creates the `Music` |
| `src/core/music.ts` | the sequencer, the instruments, ducking, the page-watching scene finder, the `window.__music` test hooks |
| `src/core/tunes.ts` | the tunes as data (one function per scene writes one loop of notes), the fanfare and the lullaby flourish |
| `src/core/ambience.ts` | random sparse birds, breeze, clock tick, fridge hum |
| `src/ui/sound-toggle.ts` / `.css` | the round speaker switch on the title screen |
| `tools/tests/sound.mjs` | the test (scenes, switch, voices, "listening by numbers", pictures) |

## How it works

* **Sequencer**: a 30 ms `setTimeout` chain schedules the next 0.25 s of notes on the `AudioContext` clock
  (never on the timer's), so a slow frame cannot make the music stutter. After a gap (tab hidden, phone locked,
  context suspended) the tune starts over instead of bursting out the notes it missed.
* **Voices**: at most 12 notes sound at once (`MAX_VOICES`). A note that would be the 13th is dropped; ambience
  gives way first (it may only use 9). No `ScriptProcessor`; every oscillator/noise source is started *and*
  stopped when it is scheduled, and its gain node is disconnected when it ends.
* **Loops**: each tune is 16 to 32 bars; `build(loop)` varies a little on every pass (a celesta echo, a
  different carol, thinned notes), and the loop counter is remembered per tune so coming back to a place
  plays the next variation.
* **Scene change**: a new layer fades in over 1 s while the old one fades out; the old one is disconnected afterwards.
* **Master chain**: effects `out (0.8)` and the music bus both go into one `master` gain, then the compressor the
  effects always had (threshold -14 dB, ratio 5). The music has its own soft limiter before it
  (threshold -26 dB, ratio 12) so its transients never reach the compressor's knee and never change the effects.
* **Ducking**: a loud effect (`tone` with `vol >= 0.15`) lowers the music by about 4 dB for a fifth of a second,
  then it comes back; the finish fanfare and the lullaby duck it more.
* **Phone**: the scheduler stops when the page is hidden or the music is off (no timer at all), and the scene
  watcher slows to once a second while hidden.

## What plays where

| Scene | Tune | Instruments | bpm | Key | Ambience |
|---|---|---|---|---|---|
| `title` | original, 16 bars | music box, celesta twinkle (every other loop), soft pad, a low bass note | 72 | G | none |
| `home` (day) | original 16 bars, every other loop quotes a carol: Jingle Bells, Deck the Halls (16 bars, once per loop), We Wish You a Merry Christmas (3/4) | music box, celesta echo, pad, bass | 76 / 84 for We Wish | C (G for We Wish) | clock tick, fridge hum |
| `home` (evening, `home_night`) | Silent Night (6/8, all 24 bars, a few soft celesta notes over the last two held bars), then a rocking lullaby on the other loops | music box, celesta, pad | 54 (a beat = a dotted quarter) | C | clock tick, fridge hum |
| `town` (driving) | bouncy 16 bars | marimba melody, ukulele chucks on 2 and 4, plucked bass, soft kick, one pad note, bells at phrase ends | 104 | F | birds, breeze |
| `park` (on foot in town) | the town tune thinned out (about half the melody notes), one soft chuck a bar | marimba, uke, bass, pad | 96 | F | more birds, breeze |
| `school` (lesson) | bright 16 bars | marimba, celesta echo, soft wood tick, pad | 92 | G | none |
| `recess` | the town tune, brighter | marimba + toy-piano octave, ukulele, kick, shaker | 108 | G | birds, breeze |
| `squishy_shop` | bubbly 16 bars | toy pluck, bubble blips (random), plucked bass, tiny shaker, bells | 100 | D | none |
| `tennis` | light, sparse | a few marimba phrases, a low bass note, a soft kick and wood tick; no high noise (the ball needs the room) | 100 | A | birds, breeze |
| `dojo` | calm 16 bars, long gaps | koto-like pluck, soft wood block, a low drone (D and A) | 70 | D minor pentatonic | none |
| fanfare | 2 s | celesta, marimba, bells | - | C | - |
| lullaby flourish | 3 s | music box, pad | - | C | - |

The four carols (Jingle Bells, Deck the Halls, We Wish You a Merry Christmas, Silent Night) are in the public
domain; the notes are written out by hand in `tunes.ts`.

## How the scene is found (no calls from game code)

`detectScene()` in `music.ts` looks at the page four times a second:

1. `#game .hud .title` showing: `title`.
2. `#game[data-place]` (the router sets it; `?place=` in the URL until it does): `town`, `school`, `tennis`, `dojo`,
   `squishy_shop`; an unknown place (`clips`) is silent. No `data-place`: `home`.
3. In `town`: `window.__lt.scene.mode` is `foot` or `board` -> `park`, else `town`.
4. In `school`: `window.__lt.scene.phase` is `recess` or `toClass` -> `recess`, else `school`.
5. At `home`: `window.__lt.scene.snapshot().evening` (the evening light flag; the save's `outingDoneToday` as a fallback) -> the night tune.

Steps 3 to 5 read the scene object that the test hooks (`installHooks` in `src/hooks.ts`) already expose;
if that hook is ever removed the town is always "driving", the school always "lesson", and home always "day".

Two moments are also found from the DOM:

* a finish card appearing (`.pl-school-card.end`, `.pl-xmas-card`, `.pl-tennis-end`, `.pl-dojo-end`, shown) plays the **fanfare**;
* a tap on the HUD's "Good night" button (`.hud .action[data-id="goodnight"]`), or the day counter changing at home, plays the **lullaby** flourish.

## The sound switch

Top-right of the **title screen only** (60 px round button inside the title card, so it goes away with it).
Taps cycle **all on -> music off (effects stay) -> all off -> all on**. Stored in `localStorage`
`little-town-sound` (`all`, `fx`, `off`), not in the game save. `audio.mode` / `audio.setMode()`; with `off` the
effects return before creating any node and the music is stopped; with `fx` the music scheduler is stopped (no timer).

The first touch anywhere (pointerdown, touchend, pointerup, click) also unlocks the audio, so the title music
starts on the first tap even if that tap is not on Play.

## Hook-ups for the director

None are needed: everything above is found from the page. Optional, if a more exact moment is wanted:

* Fanfare on an end card that is not in the list above: `import { music } from '../../core/audio'` then `music.fanfare();` where the card is shown.
* Lullaby when the bed is tucked in: in `src/game/home-scene.ts`, inside `goodNight()` as its first line: `music.lullaby();` (it ignores a second call within 6 s, so it does not double up with the automatic one).
* Scene detection reads `scene.mode` (town), `scene.phase` (school) and `snapshot().evening` (home) through `window.__lt.scene`. If those names change, update `detectScene()` in `music.ts` (and `tools/tests/sound.mjs`).

## Test and numbers

`node tools/tests/sound.mjs --dist <dir> [--out <dir>] [--only scenes,voices,pictures]` (needs a build in `<dir>`).
"Listening by numbers": every tune is rendered for 30 s with an `OfflineAudioContext` through the same master
chain, to `<out>/<scene>.wav` (mono, 22 kHz), and the test checks peak, RMS, silent share and the share of energy
below 200 Hz, between 200 Hz and 4 kHz, and above 4 kHz. Levels per tune are `level` in `tunes.ts`; to re-balance
after changing a tune, render, and scale `level` by the dB difference to the target (about -29.5 dBFS RMS;
tennis -31.5 and dojo -32 on purpose).
`window.__music.state()` shows the scene, whether it is playing, the bpm, the voices sounding, the setting
and whether the scheduler timer runs.

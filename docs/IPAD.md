# Arianna's iPad (the game's menu, in first person)

A round button in every scene's HUD lifts her iPad: she takes it out with both hands (`ipad_out`), the camera glides
over her shoulder into her eyes, her first-person hands raise it (`ipad_fp.glb`, clip `raise`), then the camera eases
in until the screen is 94% of the page's width (the case's sides may run off; its top and bottom, her thumbs on the
lower corners and a band of soft world stay in view; on a short, wide page it fits by height) and the menu is on its
screen. A tap outside the screen puts it away (the same, backwards: the camera eases out, `lower`, the camera pulls
back, `ipad_away`). Open about 1.3 s, close under 1 s. While it is out, game time stands still: the scene is not
updated, no timer runs, no message arrives. At her eyes the scene's markers, hints, sparkles and anything right in
front of her face are out of sight; she looks away from a wall or a person right in front of her, and the glide comes
down from above her when a wall is in its way.

## Files

| File | What |
| --- | --- |
| `src/game/ipad/ipad.ts` | `Ipad`: the button (place, badge, wiggle, first-time hint), the lift and the put-away timelines, the glide camera, the prop in her hand, the first-person rig, drawing while it is out, trips from the map, the test hooks. |
| `src/game/ipad/apps.ts` | `IpadScreen`: the screen as page elements at one design size (360 x 480, about its real size on a 390 x 844 phone up close), mapped onto the 3D screen by a CSS `matrix3d` every frame, also while it comes up and goes down; the home screen and the five apps, each with a fixed bottom bar and its Home dot; `paint()` draws the home screen on a canvas for the little iPad in her hand (third person). |
| `src/game/ipad/data.ts` | What the apps show, read from the game: messages (over the quests), the to-do list, the keepsakes, the map's pins; the iPad's save slice (`placeSave('ipad')`: delivered, read, hinted). |
| `src/game/ipad/soft.ts` | `SoftWorld`: the world behind the iPad at half size, blurred, darker at the edges; drawn once while nothing moves. |
| `src/game/ipad/host.ts` | `IpadHost`: what a scene tells the iPad. |
| `src/game/ipad/ipad.css` | The button and the screen. |

`main.ts` makes one `Ipad`; while it is out (`ipad.holding`) `step()` skips `clock`, the scene and the HUD and calls
`ipad.update(h)`; `draw()` lets `ipad.render()` draw. `ipad.glb` and `ipad_fp.glb` are fetched 3.5 s after the game is
playable (outside the start budget of `tools/tests/load.mjs`); the button shows once they are in (both are resident).
Four seconds (game time) later the squishy album's pictures are made, three a frame. The first-person hands are moved
(in code) from a third of the way up the case's sides to its lower corners, so the page screen up close never covers
the thumbs.

## How a scene joins

Give the scene a method `ipadHost(): IpadHost` (make the object once). The iPad asks it every frame:

- `free()`: the button may show now (no mini-game step, rally, quest camera beat, line, reward card, sheet; the car
  stands). Use `awayBusy()` from `data.ts` for the quest line / card out of the house.
- `body()`: `{ actor, stands }`. Standing (and in an idle clip) she plays `ipad_out` / `ipad_away` and holds the prop;
  otherwise (seated in the car, at a desk) the camera only glides to her eyes. `null` with `eye()`: no body (the
  squishy shop). `keep()` (optional): what she sits in (the car), never put out of sight at her eyes.
- `here()`: `'home'`, `'town'`, `'park'` (on foot) or the place id: the map's "You are here", and the end of a trip.
- `go(to)`: the next leg of a trip by the scene's own way: the home leaves by the garage door, the town auto-drives
  (`goTo`) and goes in when it has parked (`ipadTrip`), the park walks back to the car first (`backToCar`), a place
  calls its own leave. `'ok'` (done here), `'later'` (asked again next frame), `'no'`.
- optional: `canLeave()` (a place mid-lesson: the map shows "After the lesson"), `going()`, `spot()` (the car on the
  map), `again(id)` (Play again: the home), `guide()` (after a reply), `hold(on)` (put the racket down),
  `buttonTop()`.

Joined: home, town (car and on foot), tennis, dojo, school, shoe store, squishy shop (its shelf keeps a column on
the right free for the button).

## Messages come from the quests

There is no message list of its own. The quest on offer (`quests.offered()`) is a new message from its giver; it
"arrives" (ding, wiggle, red badge) the first time the button shows after the offer starts, and stays new until she
opens the thread or replies. The quest she is on is the open conversation ("You are doing this now"); finished quests
are old threads with a tick. A reply closes the iPad and calls `host.guide()`: at home Baxter whistles and leads
(`guide.whistle()`); in town Baxter's "Let's go!" drives to the quest's place; the intro then plays as always.

**A new quest's message:** add one entry to `MSG` at the end of `src/game/quests/text.ts`:
`myquest: { msg: 'Short line from the giver!', reply: 'Her short answer!' }` (`from` only if someone other than the
giver sends it). Without an entry the message is "Can you help me?" / "On my way!". The face is the speech bubbles'
`FACE`; the name is `NAME` in `data.ts`.

## Test hooks: `window.__lt.ipad`

`state()` (ready, state, app, button box, unread, trip, stands, bodyHidden, softness, here, free, prop, cam),
`open()`, `close()`, `rects()` (the projected 3D screen, the page screen, the case; column px), `describe()` (app,
thread, pin, every tap target), `messages()`, `tap(name)` (an action such as `app:map`, `reply:shoe`, `pin:tennis`,
`go:tennis`, `home`; or words on screen; or `reply`), `app(id)`. Suite: `tools/tests/ipad.mjs`.

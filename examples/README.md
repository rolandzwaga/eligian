# Eligian Examples

This directory contains the Eligian Tour, the examples of https://eligian.dev/examples/, two example
libraries, and library-import test cases.

The website shows an example next to its code, with the lines that are playing lit up. Which programs
it shows, and the words around them, are in `website/examples.mjs`.

## The Eligian Tour

**[eligian-tour/](eligian-tour/)** is a presentation about Eligian, written in Eligian: a hub and eight
chapters (Timeline & Time, Actions & Composition, Logic & Data, Timeline Power Tools, Files & Imports,
Engine Reach, The Editor, The Command Line). Each chapter is an annotated walkthrough: the code pane
reveals the snippet it explains, the effect pane runs it, and the chapter itself is written with the
constructs it teaches. The editor and CLI chapters reenact VS Code and a terminal in CSS-built mock UI,
with every string copied from the real tools.

- Watch it: https://eligian.dev/tour/ (built by `.github/workflows/pages.yml` with
  `eligian … --bundle`), or locally with `eligian dev examples/eligian-tour/tour.eligian --open`
  (from the repo root: `node packages/cli/bin/cli.js dev examples/eligian-tour/tour.eligian --open`).
- Every chapter has an address: Engine Reach is
  https://eligian.dev/tour/#/engine-reach, and the same hash works under `eligian dev`. Each timeline
  declares a `route`, the hub's cards are the menu over those routes (a `NavigationController`), and the browser's
  Back and Forward buttons move between the chapters you visited.
- Keys: `1`–`8` open a chapter from the hub, `Esc` returns, `space` pauses, `r` replays.
- Files: `tour.eligian` (the hub and every chapter timeline), `presentation.eligian` (the walkthrough
  library), `layout.html`, `tour.css`, `locales.json`, `hint.html`, `host.js` (a host module);
  `storyboards/` holds one storyboard per chapter and `ELIGIUS_EXECUTION_MODEL.md` the runtime model the
  tour relies on.
- Like every example except the error cases under `libraries/`, it is checked in CI: `pnpm run check:examples`, `pnpm run smoke:examples`,
  `pnpm run smoke:examples:determinism` (every position looks the same however the playhead got
  there) and `pnpm run fmt:examples`.

## One race, five clocks

**[race/](race/)** tells the fable of the hare and the tortoise five times. The events are the same;
the clock that moves them is another one each time:

| Program | `using` | What moves it |
| --- | --- | --- |
| `play.eligian` | `raf` | a play button, and a handle to drag through the story |
| `film.eligian` | `video` | `race.mp4`, with subtitles and labels in four languages |
| `aloud.eligian` | `audio` | `fable.mp3`, with the words lit up as they are spoken |
| `scroll.eligian` | `scroll` | the scroll position |
| `keys.eligian` | `keyboard step 2s` | the arrow keys |

- Shared: `race.eligian` (the narrator), `scene.html` (the picture), `story.html` (the lines),
  `race.css`. The timeline writes where each animal is with `setParameter` and
  `animateParameter`; a `CssParameterController` makes CSS variables of them and `race.css` draws the
  rest. Only `keys.eligian` has a host module, for the keys on the screen.
- At every moment exactly one event says where an animal is, so a jump to any position is right.
- The voice in `fable.mp3` is made with [ElevenLabs](https://elevenlabs.io). Keep that credit where you
  use the recording. `race.mp4` is this scene, filmed.

## Drawing and animation

Three programs that hand the timeline something else to move:

- **[canvas-globe/](canvas-globe/)**, a race around the world. `renderer Globe` in `extensions`
  is a class of `host.ts` that draws with WebGL on a canvas, which the `init` block attaches to
  `#stage` with the `CanvasController`. `globe.frag` is imported as a shader and reaches the
  renderer as text; `world.ts` has the coastlines. The timeline moves three parameters
  (`rotation`, `hare`, `tortoise`), and nine `PinnedLabelController`s keep elements of the page at
  a point of the globe: one at a world point (`[0, 1, 0]`), the others at names that the renderer
  projects itself.
- **[gsap-animations/](gsap-animations/)**, the cast on three cards. `tween` runs on the clock of
  the timeline, `choreography Hop` is a class of `host.ts`, and GSAP's Flip plugin morphs a card
  into a page: with `captureFlipState` and `playFlip` while it plays, and through `setup` when a
  visitor jumps to a route. `flip-jumps.ts` is the recipe that Eligius ships in
  `node_modules/eligius/src/recipes/gsap/`, copied unchanged. To use GSAP in a project of your own,
  run `npm install gsap` there. It has its own [licence](https://gsap.com/standard-license); this
  repository contains no GSAP code.
- **[lottie/](lottie/)**, a tortoise that hides in its shell. `tortoise.json` is a Lottie animation
  of two seconds, played by [lottie-web](https://github.com/airbnb/lottie-web)
  (`npm install lottie-web`). The timeline sets its `progress`: forward, still, and backward.

## Interaction and data

- **[slide-deck/](slide-deck/)** (with notes for the speaker, at `/speaker` of `eligian dev`): `using keyboard step 1s`, a `route` for every slide, and a
  `NavigationController` that makes the menu of them.
- **[quiz/](quiz/)**: a timeline for every screen, and buttons, a form, conditions, a shared score and
  `saveToStorage` for the best one. No host module.
- **[live-quiz/](live-quiz/)**: two programs that send each other messages. `stage.eligian` asks the
  questions and counts the answers, `phone.eligian` sends them, and `quiz.eligian` declares the
  messages for both. Watch them side by side in one browser with
  `node packages/cli/bin/cli.js dev examples/live-quiz/stage.eligian examples/live-quiz/phone.eligian --open`.
  With real phones in the room: `eligian present`, see the comment in `quiz.eligian`.
- **[live-chart/](live-chart/)**: `loadJson` for one of two data files, a `for` loop that gives every
  bar its height, and a `stagger` that shows them minute by minute.
- **[languages/](languages/)**: a `languages` block, a locales file, and `LabelController`s that
  write a sentence again when the language changes. The buttons are a `LanguageController`.

The drawings of the animals are in **[cast/](cast/)**, and the play button and the slider
under eight of the examples in **[controls/](controls/)**: a library with one action, and its
HTML and CSS. The controllers are Eligius' own. Watch any of them with `eligian dev`, for example `node packages/cli/bin/cli.js dev examples/quiz/main.eligian --open` from the repo root.

## Files

### Library Files
Located in `libraries/`:

- **[animations.eligian](libraries/animations.eligian)** - Reusable animation actions:
  - `fadeIn()`, `fadeOut()` - Opacity animations
  - `slideInLeft()`, `slideInRight()`, `slideOut()` - Transform animations
  - `scaleIn()`, `rotate()` - Scale and rotation effects
  - Private helper `resetTransforms()`

- **[utils.eligian](libraries/utils.eligian)** - Safe utility actions:
  - `safeAddClass()`, `safeRemoveClass()`, `safeToggleClass()` - Class manipulation helpers
  - `safeSetContent()` - Content setting helper
  - `batchAddClass()`, `batchRemoveClass()` - Batch operations on multiple elements
  - Private helper `debugLog()`

- **[nested/](libraries/nested/)** - Library import chains:
  - `chain-test.eligian` imports `a.eligian`, which imports `b.eligian`, which imports `c.eligian`
    (`chain-test.json` is a compiled output of it from November 2025, not regenerated since;
    `test-styles.css` its styles)
  - `cycle-test.eligian` imports `cycle-a.eligian` and `cycle-b.eligian`, which import each other:
    a circular-import error on purpose (left out of `check:examples` and `smoke:examples`)

- **[errors/](libraries/errors/)** - Library import errors on purpose (left out of every examples
  script):
  - `broken.eligian` - a syntactically broken library; `broken-import.eligian` imports it
  - `missing-import.eligian` - imports a library file that does not exist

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
| `play.eligian` | `raf` | a play button, and a bar that goes anywhere |
| `film.eligian` | `video` | `race.mp4`, with subtitles and labels in four languages |
| `aloud.eligian` | `audio` | `fable.mp3`, with the words lit up as they are spoken |
| `scroll.eligian` | `scroll` | the scroll position |
| `keys.eligian` | `keyboard step 2s` | the arrow keys |

- Shared: `race.eligian` (the narrator), `scene.html` (the picture), `story.html` (the lines),
  `race.css` and `host.ts`. The timeline writes where each animal is with `setParameter` and
  `animateParameter`; the host module makes CSS variables of them and `race.css` draws the rest.
- At every moment exactly one event says where an animal is, so a jump to any position is right.
- The voice in `fable.mp3` is made with [ElevenLabs](https://elevenlabs.io). Keep that credit where you
  use the recording. `race.mp4` is this scene, filmed.

## Canvas Globe

**[canvas-globe/](canvas-globe/)** is a small canvas presentation: a 2D host renderer (`Globe`,
declared as `renderer Globe` in `extensions`) drawn on a canvas that the `init` block attaches to
`#stage` with the `CanvasController`. The timeline turns the globe with `animateParameter` on its
`rotation` parameter. Two labels are pinned to the globe with the `PinnedLabelController`: one at a
world point (`[0, 0, 1]`), one at the named anchor `"ISS"` that the renderer projects itself. The
shader import of `globe.frag` registers the file as a template, and `@globeFrag` in the renderer
options reaches the renderer's `setup` as the file's text.

- Watch it: `eligian dev examples/canvas-globe/main.eligian --open` (from the repo root:
  `node packages/cli/bin/cli.js dev examples/canvas-globe/main.eligian --open`).
- Files: `main.eligian` (the program), `host.ts` (the host module with the `Globe` renderer),
  `globe.frag` (the shader imported as a template), `layout.html`, `styles.css`.
- Like the tour, it is checked in CI: `pnpm run check:examples`, `pnpm run smoke:examples`,
  `pnpm run smoke:examples:determinism` (every position looks the same however the playhead got
  there) and `pnpm run fmt:examples`.

## GSAP animations

**[gsap-animations/](gsap-animations/)** animates three cards with GSAP: `tween` on the timeline's
clock, a `choreography` of the host module, and Flip morphs between the two views, connected in the
host module's `setup`.

- Watch it: `eligian dev examples/gsap-animations/main.eligian --open`, then click the first card.
- Files: `main.eligian` (the program), `host.ts` (the choreography and the Flip set-up),
  `flip-jumps.ts` (the recipe that Eligius ships in `node_modules/eligius/src/recipes/gsap/`,
  copied unchanged), `layout.html`, `styles.css`.
- To use it in a project of your own, run `npm install gsap` there. GSAP has its own
  [licence](https://gsap.com/standard-license); this repository contains no GSAP code.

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

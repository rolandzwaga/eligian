# Roadmap: `eligian render`, a presentation as a video file (spec 063)

Line references and measurements are from 2026-12-27 (Eligius 4.8.0, Eligian CLI 1.9.2, Windows 11); re-verify them before use.

## 1. Goal and non-goals

### Goal

`eligian render film.eligian -o film.mp4` writes a video of the presentation, for places that take a video and not a web page.

- Every frame is right, whatever the speed of the machine: the page's time stands still while a frame is captured.
- The sound of the presentation is in the file.
- Player controls are not in the picture.

### Non-goals

- Recording what a viewer does: clicks, a pointer, a choice in a quiz.
- Timelines that a viewer moves (`using scroll`, `using keyboard`), in the first version. The command says so and stops.
- Live streaming, video editing, subtitles as a separate track.
- A render button in VS Code. It can call the command later.

### Success criterion

`examples/race/play.eligian` (`raf`), `film.eligian` (video), `aloud.eligian` (audio), `examples/canvas-globe` (WebGL) and `examples/gsap-animations` each render from start to end with one command. The picture and the sound of `film` and `aloud` stay together to the last second, and no player controls are visible.

## 2. What the prototype showed

The code is in `prototype/` (a throwaway: it has a fixed path to Chrome and uses the ffmpeg on the `PATH`). It bundles the program, opens the bundle in headless Chrome, and captures frame by frame at 1280x720, 30 fps.

| Question | Result |
|---|---|
| Is the motion right? | Yes. `--hare` in `race/play` is within 0.0005 of its 232 units in all 300 frames; a CSS fade of 0.3 s takes 0.3 s |
| Do two runs give the same video? | Nearly. The globe and the GSAP example: identical. The race: in some runs one frame differs, in fading text, by at most 2 of 255. `aloud`: three frames differed between one pair of runs (not measured), none among three later runs |
| Video and audio timelines? | Yes, with a media clock of our own (`media.js`). The file has the picture and the sound at the same length (3.0 s of `aloud`) |
| How fast? | 10 s of `race/play` in 12 s alone, and 16 to 18 s with three other renders beside it |
| Can Chrome encode by itself? | `isConfigSupported` says yes for H.264, AV1, VP9, AAC and Opus in Chrome on this machine. Nothing was encoded with it yet |

How it works:

1. **`clock.js`** runs before any script of the page and replaces `performance.now`, `Date`, `requestAnimationFrame`, the timers and `document.timeline.currentTime`. Time moves only by `step(t)`. Timers that are due run in order, then the animation frames.
2. **CSS animations and transitions** do not follow a replaced clock. After every step each one from `document.getAnimations()` is paused and set to its own time.
3. **`media.js`**: `play()` starts nothing. Every step seeks the element, waits for `seeked` and sends `timeupdate`. It keeps a list of what played from when, which is what the sound track needs.
4. **`controls.js`** hides the player controls (section 4, phase 3).

Found on the way:

- **Reduced motion.** Headless Chrome takes over the setting of the machine. With animations off in Windows, the fades were gone without any message. The renderer must set `prefers-reduced-motion` itself.
- **Seeking needs range requests** from the server. `eligian dev` has them (`packages/cli/src/dev/dev-server.ts`).
- **The tour stops at its menu**: the hub waits for a click, so the video stands still.

## 3. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | Form | A command of the CLI, `eligian render` | User, 2026-12-27 |
| D2 | Player controls | **Hidden by default**, with an option to keep them | User, 2026-12-27 |
| D3 | Play or seek? | **Play** on a stepped clock. A seek per frame would skip CSS transitions and the host's own animations | Proposed, from the prototype |
| D4 | Browser | The Chrome or Edge that is installed, driven over its DevTools protocol with Node's own `WebSocket`; no download, no new dependency. `--browser <path>` for another one | Proposed |
| D5 | Encoder | **Chrome itself**, with Mediabunny compiled into the CLI | User, 2026-12-27; tested, see Q1 |
| D6 | Defaults | 1920x1080, 30 fps, MP4 with H.264 and AAC | Proposed |

## 4. Phases

### Phase 1: a `raf` timeline to a silent MP4

**Status: built 2026-12-27**, CLI 1.10.0. `race/play`, the globe and the GSAP example render from start to end at 1080p, in 88, 100 and 50 seconds side by side, with the exact length. The test of the motion (`render-video.spec.ts`) plays the video again and measures a box that a CSS transition moves; it passes in Chrome on Windows and in Chrome 143 on Linux. It also runs in CI, whose Linux runners should have Chrome: not seen yet. It also works in Edge on Windows, and from the packed npm package. Not tried: macOS, and a Chromium without H.264.

Added to the plan: SVG animations (SMIL) follow the clock too, a step waits for `fetch`, images and fonts, and an existing file is only replaced with `--force` (the default name of `race.eligian` is `race.mp4`, the clip of another example).

1. The `render` command: `-o`, `--size`, `--fps`, `--from`, `--to`, `--browser`; progress on stderr.
2. Reuse the bundler for the page and move the file serving with ranges out of `dev-server.ts`, so that both use one.
3. The stepped clock, with tests of its own: order of timers, nested timers, `cancelAnimationFrame` inside a frame, an animation that is added, finished or cancelled halfway.
4. The end: the timeline's duration. A program with `loop` renders one round.
5. Errors: no browser found, the engine does not start, an error of the page while rendering (located in the source through the Eligian map, as `eligian dev` does). A render that fails leaves no half file under the name of the output.

Exit: `race/play`, the globe and the GSAP example render from start to end; the check of the motion from section 2 is a test. CI needs a browser for that test: decide in this phase whether it runs there or only locally.

### Phase 2: sound, and video timelines

**Status: built 2026-12-27**, also in CLI 1.10.0. `film` and `aloud` render from start to end (36 s at 720p, in 120 and 91 seconds side by side with a third render). Measured in the files: the sound of `aloud` lies on the same sample as `fable.mp3`, up to 34 s and with `--from 9`; every frame of `film` that moves shows the frame of `race.mp4` that belongs to its time. `film` has no sound, as its video has none. `render-media.spec.ts` tests the media clock and `render-sound.spec.ts` measures two tones in a real video; both pass on Windows and on Linux.

Found on the way:

- Chrome on Linux has no AAC encoder: the sound is Opus there, with a warning.
- A video without any sound gets no sound track. The track has to be declared before the first frame, so the files of the bundle count as well as those in the page. A sound from elsewhere that comes later, in a video without a track, is named in a warning.
- Sound at another speed gets another pitch, with a warning.
- Not measured: a long video that is slow to seek (section 6), and `loop` on a media timeline.

1. The media clock for `using video` and `using audio`, and for media elements that the layout or an operation plays.
2. The sound track from the list of what played: start, offset, volume, mute, a pause halfway, two sounds at once.
3. Sound made with Web Audio is not captured. Detect it and say so.

Exit: `film` and `aloud` render from start to end. The sound at the end of the file lies within one frame of the picture.

### Phase 3: made for video

**Status: built 2026-12-27**, also in CLI 1.10.0. Looked at in stills of every example that renders: no bar, no player, no empty strip. A chapter of the tour renders by its route.

How the gaps below were closed:

- The mark is `data-eligian-render` on `<html>`. The examples use it for the strip under the stage and for what only a click needs: "All cards", the language buttons, the two races of the chart, the Hub and pause buttons of the tour.
- `data-eligian-keep` keeps an element, and everything around it, whatever the rule says. In `aloud` the waveform goes, as it is the progress bar there.
- With `--keep-controls` the mark is not set: the page is as it is on the web.
- A parent with only a bar and answer buttons is still hidden as a whole. `data-eligian-keep` is the way out.
- `--route` plays the timeline from its start without a picture, as `--from` does, so what came before the route has happened.
- Several routes in one file: not built (Q3).

1. **Hiding the controls** (D2). The rule of the prototype: start at a bar (`input[type=range]`, `progress`, the roles `progressbar` and `slider`, the target of a `ProgressbarController`), go up as long as the parent holds nothing but controls, and never hide an element that holds the container of a timeline. It hid the right element in `race/play`, the globe, the GSAP example, the tour, `film` and `aloud`. In the compiled config a controller is a `getControllerInstance` operation after the `selectElement`, not `addController`. Known gaps:
   - The stage of the globe and of the GSAP example keeps 68px free for the bar, and that strip stays empty.
   - In `aloud` the waveform is a progress bar, so it goes too, with the time beside it. An author may see it as part of the picture: point 2 has to let them keep it.
   - The parent of a bar may also hold buttons that are not player controls: a parent with only a bar and, say, answer buttons would be hidden as a whole. Not seen in an example.
   - Other things to click stay visible: the "All cards" button, the hint "Click a card" of the tour.
2. **The author's own say**: a mark on the page (for example an attribute on `<html>`) so that a stylesheet can lay out for video, and `--hide <selector>` and `--keep-controls` on the command. The mark solves the gaps above where the rule cannot.
3. **Where to start**: `--route <name>` or `--timeline <name>`, for programs that wait for a click. Rendering several routes one after another into one file is an open question (Q3).
4. `--language` for programs with `languages`.

Exit: the examples of the success criterion have no controls and no empty strip, and one chapter of the tour renders by its route.

### Phase 4: documentation and reach

**Status: built 2026-12-27.** The README files, LANGUAGE_SPEC 12.6, the docs chunk `render-video`, and the page of *Play* on the website, which shows the same program as a video. The website build makes that video itself with `eligian render`, so it needs a browser there; `--no-video` skips it.

**Decision: no MCP tool** (proposed). A render takes minutes, longer than many clients wait for a tool, and its result is a file that the agent cannot look at. Agents have a terminal: the chunk `render-video` gives them the command.

CLI README, LANGUAGE_SPEC (the mark for stylesheets), a chunk in `eligian_docs`, CHANGELOG and version bump, the website: a video of an example made by the command. Decide whether coding agents get an MCP tool for it.

## 5. Open questions

- **Q1, answered (user, 2026-12-27): a.** The same 300 frames of the race at 720p: Chrome 2.0 MB with VMAF 97.6, ffmpeg (x264, crf 16) 0.6 MB with 97.4. So the quality is as good, and the file about three times as large. Chrome's own conversion of the colours gives the full range, which some players show with the wrong contrast; `page/i420.ts` converts to the limited range. The question was: who encodes?

  | | For | Against |
  |---|---|---|
  | **a. Chrome itself** (WebCodecs), with Mediabunny (1.66.8, MPL-2.0) to write the MP4. Recommended | The user installs nothing but a browser | Not tried yet; a Chromium without licensed codecs may lack H.264; a new dependency (12 MB unpacked) |
  | **b. ffmpeg on the `PATH`** | Tried and works; every format | The user has to install it |

- **Q2 (phase 1):** is a transparent background or a GIF worth an option?
- **Q3 (phase 3):** several routes or timelines in one file, and in which order?

## 6. Risks

- **One wrong picture, cause not found (2026-12-27).** In one run of the whole CLI suite, a frame of `render-choices.spec.ts` had white from the left edge, where the word had to start at 100. It did not come back in about 150 renders under load; the time, timeline and classes in the page were right in the 12 that logged them, and 1,400 screenshots of moving boxes were right too. The best guess is that the browser still showed the empty tab. So the page now covers itself with a test colour before the first frame, and pictures are thrown away until one has it. The test names every frame it saw if it fails again.
- **Time that is not replaced.** A web worker, an `<iframe>`, an animated GIF and Web Audio keep their own time. The render warns when a page has one.
- **Host code that waits for real time**, such as a `fetch` during the presentation: a step waits for it, up to 10 seconds. `examples/live-chart` renders. A web socket or an event stream is not waited for.
- **Fonts and images that load late** show up as a jump. The prototype waits for `document.fonts.ready` once, at the start.
- **A video that is slow to seek** makes rendering slow: every frame is a seek. Measure it on a long clip in phase 2.
- **WebGL without a graphics card** (CI, a server) is drawn in software: slower, and the pixels can differ.
- **Long presentations**: at the measured speed, 10 minutes of video at 720p takes at least 12 minutes. 1080p took 2.4 times the length of the video, with two other renders beside it.

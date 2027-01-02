---
id: verification-ladder
title: "Verification ladder"
kind: workflow
use_cases:
  - "verify a presentation"
  - "Eligius DevTools"
see:
  - "findings"
  - "storyboard"
  - "diagnostics"
  - "presentation-patterns"
  - "accessibility"
card: "check, review warnings, fmt, smoke with scenarios, determinism, then dev: each rung clean before the next."
---

# Verification ladder

`eligian_verify({ paths, scenario })` climbs rungs 1 to 5 in one call; run it when check is clean, then look (rung 6). A presentation is not done before.

It also opens the page in the installed Chrome or Edge, at every beat (`npx eligian a11y main.eligian`): WCAG 2.2 AA, the Tab key, what reduced motion shows, and what BRIEF.md asks for. Judge its `lookAt` yourself, and give the user the list "By hand" of `accessibility`: no tool can do that.

## 1. check: 0 errors

`eligian_check({ paths: ["main.eligian"] })` (CLI: `npx eligian check main.eligian --max-warnings 0`) parses, validates, type-checks and compiles the program, runs Eligius' configuration lint over the result, then the review pass, a check of the CSS and one of the accessibility. Run it after **every** edit. Each diagnostic carries its code, the source excerpt and the fix (`suggestions`, a `quickFix`, the overlay text); `diagnostics` lists every code. Fix errors first: these last three only run on a program that compiles.

The tool's defaults are the strict ones: `lint: true`, `review: true`, `maxWarnings: 0`. Leave them on, and solve what they find: `findings`.

## 2. Review warnings: 0 warnings

The review pass reports mistakes that compile but misbehave at runtime:

- `controller-imbalance`: an `on enter` adds controllers its `on leave` does not remove (each `on click` / `on key` adds one);
- `class-never-removed`, `state-not-restored`: a class, text, style or attribute that its own range does not change back;
- `media-file-missing`, `media-from-duplicate`, `captions-file-missing`, `captions-not-webvtt`, `timeline-container-not-in-layout`, `media-timeline-first-without-start-gesture`, `entry-timeline-without-enter`: the timelines against the files and the layout;
- `asset-file-missing`, `asset-address-computed`: files of the layout and operations;
- `host-operation-in-block-without-select`, `lottie-web-not-installed` and `gsap-not-installed`: host operations, LottieController, and the GSAP operations.

`css-*`: CSS a browser skips. `unused-*`, `css-unused-class`: unused. Remove it.

Information only: `repeated-operations`, `same-action`, `action-for-one-program`, `large-action`. Before you change a shared action: `eligian_project` with `touches`.

The `a11y-*` codes are people who are left out: an image without text, a button without a name, a click without a key.

Besides these, `selector_not_in_layout` (no element matches the selector) is a warning when the program puts elements in the page, and Eligius lint findings (`eligius-<rule>`) count as well.

## 3. fmt

Once check is clean: `eligian_fmt({ paths: ["main.eligian"], write: true })` (CLI: `npx eligian fmt --write main.eligian`). It changes whitespace only.

## 4. smoke with scenarios

`eligian_smoke({ paths: ["main.eligian"], scenario })` (CLI: `npx eligian smoke main.eligian --scenario scenario.json`) compiles the program and plays every timeline on the real Eligius engine in jsdom: it seeks to each event boundary and reports runtime problems at their source (`smoke-engine-error`, `smoke-console-error`, `smoke-selector-miss` for a `selectElement` that matches nothing, `host-operation-returned-non-object`, …). Then it replays the scenario on a fresh engine and checks its assertions.

Write **one scenario step per interaction** you wired (every `on click`, `on key`, labelled seek) and assert what the storyboard says it does. For the `chapters` starter:

```json
{
  "steps": [
    { "seek": 0 },
    { "click": "#card-1" },
    { "snapshot": "chapter" },
    { "key": "ArrowRight" },
    { "snapshot": "second" },
    { "key": "Escape" },
    { "snapshot": "hub" }
  ],
  "assertions": [
    { "after": "chapter", "timeline": "Chapter 1" },
    { "after": "second", "selector": "#c1-beat-2", "hasClass": "is-visible" },
    { "after": "second", "position": 4 },
    { "after": "hub", "timeline": "Hub" },
    { "after": "hub", "selector": "#back-1", "controllers": [] }
  ]
}
```

Steps: `seek` (seconds), `click`, `key` (with an optional `in`), `navigate` (a timeline name), `wait` (milliseconds), `message` (a name and `args`) and `snapshot` (a label). Each returns the timeline, the position and a snapshot of every layout id (classes, text, visibility, controllers). Assertions name a snapshot label or step index in `after` and check `hasClass`, `notHasClass`, `text`, `visible`, `controllers`, `timeline` or `position` (seconds, `{ "sameAs": <step> }` or `{ "greaterThan": <step> }`); a failed one is `scenario-assertion-failed` with both values. `controllers: []` after leaving a view proves that its `on leave` unwired it.

Limits: a scenario applies to one program file; `timelines: ["Hub"]` (CLI `--timeline Hub`) narrows the walk of a long presentation, and `timeoutMs` stops it with `partial: true`.

When something fails or an element looks wrong, let the run show why: `trace` records the operations of the scenario, or of the walk without one. `trace: { "failed": true }` gives each failed operation with its data and, in `selectionLostBy`, the operation that took its selected element away. `trace: { "element": "#title" }` is the history of an element: which operation changed what, and at which line. `timeline`, `from` and `to` (seconds), `action` and `operation` narrow both. In `data`, a text is a value that stayed the same, `{ before, after }` one that the operation changed.

Video and audio timelines are walked too, on a media clock: the walk visits their boundaries, a scenario `seek` moves them and a `wait` while one plays advances it in real time. The clock models positions only. There is no decoding: the media file is never read, so a missing or broken file still smokes (`check` reports a missing one as `media-file-missing`). There is no autoplay policy: `play()` always succeeds, where a browser may refuse it without a user gesture (`media-timeline-first-without-start-gesture`).

## 5. determinism

`determinism:true` on the tool, `--determinism` on the CLI: `eligian_smoke({ paths: ["main.eligian"], determinism: true })` (CLI: `npx eligian smoke main.eligian --determinism`). Smoke then plays every timeline, media included, on three fresh engines, plus one per route position, and compares, at every event boundary and route position, the classes, text, style and visibility of every layout id reached by linear play through the boundaries, a seek straight to the position, and a seek to the end and back. A route position is also reached a fourth way: a jump to the route on a fresh page, as a shared link does. A viewer who scrubs, seeks to a label, comes back from a later chapter or opens a shared link must see what linear play shows. Each difference is a `position-nondeterministic` error with the timeline, the position, the element, the property (for classes, the class name) and the value of each path, located at the range that selects the element.

The usual cause is a start block that changes the DOM and an end block that does not undo it: an `addClass` with no `removeClass`, a `setElementContent` that nothing restores. Give the range an inverse end block, open (`at 5s..`) when the state must stay or a later route needs it, and smoke again. It is about three times slower: pass `timelines` on a long presentation.

## 6. Look at it

`eligian_look({ path: "main.eligian", at: [0, 4, 9] })` (CLI: `npx eligian look main.eligian --at 0,4,9`) returns pictures in the installed Chrome or Edge, with findings: an element outside the page, text cut off, an image not loaded. Compare each view with the storyboard: overlapping text and an empty view have no code.

`npx eligian dev main.eligian` (`--port`, default 5180, `--open` to open the browser) serves the bundle and rebuilds it when a file changes: CSS is swapped in place, any other change reloads the page at the same timeline and position, and a build error shows as an overlay. It is a long-running process: start it for the user or tell them to run it.

`eligian_inspect({ path: "main.eligian" })` looks into that page while it is open in a browser: the timeline and position, the recorded operations and element histories (`trace`, as in smoke) and the events. `do` plays, pauses, seeks, steps or goes to a route first; `do: { "reload": true }` records from the first operation. `do: { "seekCheck": true }` is rung 5 in this page, with its real styles, media and layout: it names the operation behind each difference. Use it for what only a real browser has, or for the state the user is looking at. Real media playback (decoding, the browser's autoplay policy, the start gesture) is verified here, not in smoke.

**Eligius DevTools** is the same recorder as a browser extension, for people. You cannot read its panel, so ask here: *Operations* is `trace`, *Element history* `trace: { "element": "#title" }`, *Events* `events`, *Seek check* `do: { "seekCheck": true }`.

In VS Code, *Eligian: Preview Timeline* plays the presentation beside the editor; an engine error becomes an `eligius-runtime` diagnostic on the operation that failed.

`dev` also reports the page's runtime errors back: each one prints in the `dev` terminal with its source location and is written to `.eligian/dev-errors.json` in the project (engine errors, console errors and warnings, selector misses, page errors; a repeat only raises its `count`). After loading the page, read that file: no file, or an empty `errors` list, means the run was clean; otherwise fix the located source and reload. When another `dev` already runs in that directory, the new one prints the name of its own file, `.eligian/dev-errors.<port>.json`: read that one.

## Before declaring done

Compare `STORYBOARD.md` with `eligian_project`'s `storyboard` section (beat rows per timeline against the compiled ranges), and with `eligian_compile` (`select: { timeline: "<name>" }`) when a beat does not behave as planned.

see: storyboard, diagnostics, presentation-patterns, accessibility

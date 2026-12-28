---
id: map-frame-parameters
title: "Frame parameters: setParameter and animateParameter"
kind: mapping
use_cases:
  - "animateParameter easing"
  - "ramp a renderer parameter over a timeline"
  - "setParameter once"
  - "drive a Lottie animation frame from the timeline"
  - "write a CSS variable from the timeline"
see:
  - "map-canvas-rendering"
  - "map-timeline-and-providers"
card: "setParameter sets a renderer, Lottie or CSS parameter; animateParameter ramps it over the event's range, with an easing."
---

## The two operations

A *parameter target* is a named object whose parameters the timeline writes: a camera distance,
a radius, a colour, a Lottie frame. Two operations reach it by its name:

| Call | Effect |
| --- | --- |
| `setParameter(target, parameter, value)` | writes `value` once, when the operation runs; any operation list may use it |
| `animateParameter(target, parameter, from, to, easing?)` | ramps the parameter from `from` to `to` over the range of the timeline action whose start operations hold it |

A value is a number, a number array, a string or a boolean. For `animateParameter`, `from` and
`to` are both numbers, or both number arrays of the same length (a colour, a position),
interpolated element by element.

`easing` is optional and defaults to `"linear"`. The 13 easings, in this order:

`linear`, `easeInQuad`, `easeOutQuad`, `easeInOutQuad`, `easeInCubic`, `easeOutCubic`,
`easeInOutCubic`, `easeInSine`, `easeOutSine`, `easeInOutSine`, `easeInExpo`, `easeOutExpo`,
`easeInOutExpo`.

Each returns exactly 0 at the start and exactly 1 at the end, so a ramp starts at `from` and ends
at `to`. Eligius' linter reports any other name.

The value of a ramp depends only on the timeline position, so pauses, seeks, scrubbing and
backward jumps show the right value without code. A `setParameter` write requests a frame, so a
paused presentation redraws it too.

## Targets

A target is declared by the `target` argument of a controller:

- `addController("CanvasController", "Globe", "globe", …)`: the renderer registered as `globe`
  (`map-canvas-rendering`); its parameter names are whatever its `setParameter` accepts, or the
  names in its `parameterNames`.
- `addController("LottieController", "./anim.json", "intro")`: a Lottie animation registered as
  `intro`, with the parameters `progress` (0..1 over the current segment) and `frame` (a frame
  number). Once a value arrives the timeline drives the animation instead of autoplay.
- `addController("CssParameterController", "race")`: the selected element registered as `race`; the
  parameter `hare` is the CSS variable `--hare` on it, for any name.

A string-literal target that none of these controllers in the program (or in a library it
imports) declares is a warning, `unknown-parameter-target`, with "did you mean". It is
not an error: a host may register a target itself, from its own code or a host controller's
`addParameterTarget`. A program that attaches a host controller, or passes a target that is not a
string literal, has an open set of targets, and nothing is reported. Inside a library nothing is
reported either; its consumers declare the targets.

At runtime an unknown target makes `setParameter` throw; an `animateParameter` binding waits for
its target (one console warning) and writes once it registers.

## Placement

Eligius runs `animateParameter` only inside the start operations of a timeline action: it binds
the ramp to that action's range. `check` classifies every call by the operation list it is in,
looking through `for`, `if` / `else` and `with`:

| Where | Result |
| --- | --- |
| an `at` event's start block, a `sequence` item's start block, `sequence each [ … ]`, a `stagger` start block | fine |
| an end block of those, `sequence … then [ … ]`, and `on leave` | warning `animate-parameter-in-end`: it acts at most once, like `setParameter`, so use `setParameter` for the final value |
| `on enter` | warning `animate-parameter-open-range`: the lifecycle action runs from 0 to the timeline's end, so it ramps over the whole timeline, and without a finite duration the value stays at `from` |
| any `action` or `endable action` body, an `on event` action, `init` | error `animate-parameter-placement`: it throws at runtime |

An action body is an error even when a timed event calls the action: a call compiles to
`requestAction` + `startAction`, which runs the callee as an action of its own, not as the
timeline action. Put the ramp directly in the event: `at 2s..6s [ animateParameter(…) ]`.

`setParameter` has no placement rule. Use it in `on enter` for a starting value, in an end block
for a final value, and in an action body.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"
extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#panel")
  addController("CanvasController", "Globe", "globe", { speed: 2 })
]

timeline "Spin" in "#stage" using raf {
  on enter [
    setParameter("globe", "spin", 0)
  ]
  at 0s..4s [
    animateParameter("globe", "spin", 0, 1, "easeInOutSine")
  ] [
    setParameter("globe", "spin", 1)
  ]
}
```

Read the output: the `on enter` action is open-ended (`start: 0`, no end) and holds the
`setParameter`; the `at 0s..4s` action holds the `animateParameter` with `easing:
"easeInOutSine"` in its start operations and the final `setParameter` in its end operations. The
canvas is attached in `init`, so the target exists before the first timeline starts.

## Ramps over time

- A ramp's binding belongs to one run of its action. When the action ends, it writes the value
  for the current position once (`to` past the end, `from` after a seek back before the start)
  and is released; a loop or a seek starts a new run that binds again.
- Two active ramps of the same parameter: the one made last writes; when a short ramp ends inside
  a longer one, the longer one writes again.
- A ramp starts when its action's start operations run, on the first position update at or after
  its start: up to one dispatch interval (100 ms for `raf`) of the beginning can pass first. For
  an exact first frame, write the start value earlier with `setParameter`.

## Frames are not a DSL construct

There is no frame event or per-frame block in Eligian. Per-frame drawing lives in host code: a
renderer's `render(frame)`, or `engine.onFrame` / `services.onFrame` in a host module
(`host-modules-contract`). The program only names targets and writes or ramps their parameters.

## Rules

- Attach the `CanvasController` in `init` and ramp in `at` start blocks.
- One ramp per range; use `setParameter` for a start or final value, never `animateParameter` in
  an end block or `on leave`.
- Keep ramps out of `action` bodies; when an action must set a value, use `setParameter`.
- Name each target once per engine: target names are unique, and a second registration throws.

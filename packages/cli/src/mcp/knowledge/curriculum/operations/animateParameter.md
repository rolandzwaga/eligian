---
operation: animateParameter
card: "Ramps a named parameter of a parameter target from one value to another over the range of the timeline event whose start block holds it, eased, frame by frame: seeks, scrubbing and pauses show the right value. Only directly in the start block of an at event; inside an action, also a called one, it fails at runtime."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "main" in "#stage" using raf {
  at 2s..6s [
    animateParameter("intro", "progress", 0, 1, "easeInOutCubic")
  ] []
}
```

## Idioms

- Arguments in order: `target`, `parameter`, `from`, `to`, `easing`. `from` and `to` are numbers,
  or number arrays of the same length; `easing` is optional, `"linear"` by default.
- Easings: `linear`, `easeInQuad`, `easeOutQuad`, `easeInOutQuad`, `easeInCubic`, `easeOutCubic`,
  `easeInOutCubic`, `easeInSine`, `easeOutSine`, `easeInOutSine`, `easeInExpo`, `easeOutExpo`,
  `easeInOutExpo`.
- The ramp follows the event's range: `at 2s..6s` runs it over four seconds. Lengthen the range
  to slow it down.
- Scrubbing a Lottie animation: `addController("LottieController", url, "intro")`, then
  `animateParameter("intro", "progress", 0, 1)` in the event that should play it.

## Pitfalls

- Write it directly in the start block of an `at` event. Inside an `action` it throws "animateParameter:
  only works in the start operations of a timeline action", also when a timed event calls that
  action (a call starts the action as an action of its own), and so it does in an event action.
- The binding is released when the event ends; the end block does not need to undo it.
- All arguments are erased: they are gone from the operationData after the call.

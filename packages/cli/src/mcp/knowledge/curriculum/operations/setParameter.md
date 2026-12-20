---
operation: setParameter
card: "Writes a value (a number, a number array, a string or a boolean) to a named parameter of a parameter target, once and at once. Targets are registered by a controller's target argument (LottieController, CanvasController). Unknown targets and parameters fail at runtime with a did-you-mean hint."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "main" in "#stage" using raf {
  at 0s..4s [
    setParameter("intro", "frame", 0)
  ] [
    setParameter("intro", "frame", 60)
  ]
}
```

## Idioms

- Arguments in order: `target`, `parameter`, `value`; all three are required.
- A `LottieController` added with a `target` (`addController("LottieController", url, "intro")`)
  exposes the parameter `frame` (and `progress`) under that name.
- Use it for a jump; `animateParameter` ramps a value over an event's range.

## Pitfalls

- The target must be registered before the write: add the controller in an earlier block or
  earlier in the same block.
- All three arguments are erased: they are gone from the operationData after the call.

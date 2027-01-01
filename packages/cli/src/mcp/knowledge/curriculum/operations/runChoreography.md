---
operation: runChoreography
card: "Runs a GSAP animation that a class of the host module builds (declared as choreography Name in extensions) on the selected elements, on the timeline's clock. Only in the start operations of a timed event; everything is undone when the event ends. Needs gsap in the project."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"
extensions "./host.ts" {
  choreography Hop
}

timeline "main" in "#stage" using raf {
  at 1s..4s target "#box" [
    runChoreography("Hop", { height: 60 })
  ]
}
```

## Idioms

- Use it for a sequence of steps, per-element logic or a GSAP plugin; one step is a `tween`.
- With reduced motion the steps that move jump to their end. `build` gets `reducedMotion` to return
  a calmer animation; `runChoreography("Hop", {}, true)` keeps the motion when it is the content.
- `options` reaches `build` as a frozen copy, with property chains resolved.

## Pitfalls

- The name must be declared (`unknown-choreography`) and exported under `choreographies`.
- Not in an `action` and not in end operations: `operation-place`.
- Do not `tween` the same elements, or what is inside them, at the same time.
- The rules for `build` are in `map-gsap-animations`.

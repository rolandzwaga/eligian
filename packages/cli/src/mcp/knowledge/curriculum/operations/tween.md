---
operation: tween
card: "Animates the selected elements with GSAP on the timeline's clock, so pause, seek and loop show the right picture: tween(from), tween(null, to) or tween(from, to). Only in the start operations of a timed event; the style is given back when the event ends. Needs gsap in the project."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "main" in "#stage" using raf {
  at 0s..3s target "#box" [
    tween({ opacity: 0, x: -80 }, { opacity: 1, x: 0, duration: 1, ease: "power2.out" })
  ]
}
```

## Idioms

- `tween({ autoAlpha: 0, y: 20 })` enters from there to the element's own style.
- `tween(null, { x: 100 })` moves away from the own style; `null` stands for the side not given.
- Reduced motion is taken care of: for who asked for it, what moves jumps to its end and what only
  fades still plays. `tween(from, to, true)` (`keepMotion`) is for motion that is the content.
- `stagger: 0.1` spreads the elements of one selection.

## Pitfalls

- Not in an `action` (also not one that a timed event calls) and not in end operations: `operation-place`.
- With both sides, `duration`, `ease` and the other timing keys belong in `to`: `parameter_type`.
- An open event (`at 5s..`) needs a `duration`.
- The tween is undone when its event ends; keep a lasting state in a class.
- `duration` and `delay` are in seconds here, unlike `animate`. With a unit both read the same: `duration: 500ms`.
- What is longer than the event is cut off at its end: `longer-than-event`.
- Install GSAP (`npm install gsap`); see `map-gsap-animations` for this, the allowed vars and the licence.

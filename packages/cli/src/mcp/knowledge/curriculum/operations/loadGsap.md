---
operation: loadGsap
card: "Loads GSAP and waits until it is there. The compiler adds it in a generated init action when a timeline uses tween or runChoreography, so you rarely write it. It never fails: without gsap the presentation plays without those animations."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  loadGsap()
]

timeline "main" in "#stage" using raf {
  at 0s..2s target "#box" [ tween({ opacity: 0 }) ]
}
```

## Idioms

- Leave it out: a program with a `tween` or `runChoreography` gets the init action `init-gsap`.
- In your own `init` block it replaces the generated one; use that to load GSAP at a chosen place.

## Pitfalls

- A missing GSAP is reported at runtime, not thrown; `check` warns `gsap-not-installed` before that.

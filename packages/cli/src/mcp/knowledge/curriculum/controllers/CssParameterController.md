---
controller: CssParameterController
status: recommended
card: "Lets the timeline write CSS variables: it makes the selected element the parameter target you name, so animateParameter(\"race\", \"hare\", 0, 232) sets --hare on it in every frame, and the stylesheet turns that into a picture. No code, no GSAP. Attach it in init, before the first event uses the target."
---

## Call

`target` is required: the name that `setParameter` and `animateParameter` use.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#stage" { addController("CssParameterController", "race") }
]

timeline "Race" in "#stage" using raf duration 10s {
  at 0s..2s [ setParameter("race", "hare", 0) ]
  at 2s..6s [ animateParameter("race", "hare", 0, 232, "easeInOutSine") ]
  at 6s.. [ setParameter("race", "hare", 232) ]
}
```

In the stylesheet: `.hare { translate: calc(var(--hare) * 1px); }`.

## Idioms

- A ramp writes only when its event runs, so a jump past it writes nothing. Set the value before
  and after the ramp too, as above.
- The element and everything inside it can use the variables.

## Pitfalls

- A number has no unit: multiply it, `calc(var(--hare) * 1px)`. An array is written with spaces:
  `rgb(var(--sky))`.
- The name is used as it is: `noseLength` becomes `--noseLength`.
- Two elements cannot have the same `target`.

---
operation: navigateToRoute
card: "Navigates the engine to a named route of the configuration (eligius 4.5): navigateToRoute(routeName). Not usable from Eligian yet: a program cannot declare routes, so every name is Eligius lint error eligius-E330. Switch timelines with the navigate interactions instead: on click \"<sel>\" navigate \"<timeline>\"."
---

## Example

The call compiles, but the compiled configuration has no `routes`, so the engine has nowhere
to go and `eligian check` reports `eligius-E330`:

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

action goToAppendix() [
  navigateToRoute("appendix")
]

timeline "main" in "#stage" using raf {
  on enter [
    on click "#box" run goToAppendix()
  ]
  at 0s..1s [
    with "#box" { addClass("active") }
  ] [
    with "#box" { removeClass("active") }
  ]
}
```

## Instead

- `on click "#next" navigate "Chapter 2"` (and `on key "right" navigate …`) switches timelines,
  optionally `at` a position; see `map-events-and-interactions`.

## Pitfalls

- In a timeline action, an init action or an event action on `timeline-time`,
  `timeline-route-change`, `timeline-current-timeline-change` or `timeline-firstframe` it
  navigates again on every seek or deep link into it: `eligius-W331`.
- It erases `routeName`.

---
operation: navigateToRoute
card: "Navigates to a declared route of the program (route \"<name>\" at <time>, on any timeline): navigateToRoute(\"<name>\"). It keeps the play state: a paused or ended presentation does not start, unless the second argument, play, is true. From user input it pushes a history entry, so Back returns to where the user was. In an interaction write the verb form: on click \"<sel>\" navigate to route \"<name>\". A name no route has is route-unknown; a call in a list the engine runs on its own (a timeline event, on enter, init) is route-navigation-reruns."
---

## Example

A click runs an action that navigates to the route `appendix`.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

action goToAppendix() [
  navigateToRoute("appendix")
]

timeline "main" in "#stage" using raf {
  route "start" at 0s
  route "appendix" at 1s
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

- `on click "#next" navigate to route "chapter-2"` (and `on key "right" navigate to route …`)
  does the same without an action: it keeps the play state and pushes a history entry (Back
  returns). The suffix `play` plays from the route.
- `on click "#next" navigate "Chapter 2"` switches timelines, optionally `at` a position, and
  starts the target; it replaces the history entry, so there is no Back entry. See
  `map-events-and-interactions`.

## Pitfalls

- In a timeline action, an init action or an event action on `timeline-time`,
  `timeline-route-change`, `timeline-current-timeline-change` or `timeline-firstframe` it
  navigates again on every seek or deep link into it: `route-navigation-reruns`.
- From an ended timeline (a hub with only `on enter` / `on leave` ends at once) the route is reached
  but stays stopped. Ask for playback: `navigateToRoute("chapter-2", true)`, or
  `on click "#next" navigate to route "chapter-2" play`.
- It erases `routeName` and `play`.

Routes, URLs and history: `map-routes`.

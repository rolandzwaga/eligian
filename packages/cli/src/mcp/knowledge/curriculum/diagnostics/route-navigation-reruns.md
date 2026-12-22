---
code: route-navigation-reruns
---

**Cause:** a warning: `navigateToRoute` sits in a list the engine runs on its own: a timeline event, `on enter` / `on leave`, `init`, an event action on `timeline-time`, `timeline-route-change`, `timeline-current-timeline-change` or `timeline-firstframe`, or an action or event action those reach. It runs again on every seek and deep link and overrides where the user navigated. The program still compiles. **Fix:** navigate from a click, `on click "<sel>" navigate to route "<name>"`, or from an event action on `timeline-complete`. See `map-routes`.

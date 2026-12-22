---
code: route-navigation-stays-stopped
---

**Cause:** a warning: the timeline has no timed events, no `duration` and no `loop`, so it ends at once and the presentation is stopped when the user clicks. `navigate to route "<name>"` and the menu of `NavigationController` keep the play state, so the chapter opens and stays stopped at its start. The program still compiles. **Fix:** ask for playback. For the verb, add the suffix: `on click "<sel>" navigate to route "<name>" play`. For the menu, set `play`, the second argument, to true: `addController("NavigationController", true)`. See `map-routes`.

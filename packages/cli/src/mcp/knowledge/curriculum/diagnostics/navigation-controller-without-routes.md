---
code: navigation-controller-without-routes
---

**Cause:** a warning: `addController("NavigationController")` in a program that declares no route. The controller renders a menu of the program's routes, so the menu is empty. The program still compiles. **Fix:** declare the routes in the timeline bodies, `route "<name>" at <time>`, for example `route "intro" at 0s`. The menu shows the name, or the text you give: `label "Chapter 2"`, or `label key "menu.chapter2"` for a translated one; `unlisted` keeps a route out of the menu. See `map-routes`.

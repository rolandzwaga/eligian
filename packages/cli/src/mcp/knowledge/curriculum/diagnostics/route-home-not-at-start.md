---
code: route-home-not-at-start
---

**Cause:** a warning: the first route of the program is the home route, and it is not at `0s` on the first timeline. With `routeHistory`, an empty hash and an unknown `#/<name>` open the home route, so visitors start somewhere other than the beginning. The program still compiles. **Fix:** declare a route at `0s` in the first timeline before every other route, for example `route "intro" at 0s` as the first line of that timeline's body.

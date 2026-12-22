---
code: route-home-not-at-start
---

**Cause:** a warning: the first route of the program is the home route, and it is not at `0s` on the first timeline. With `routeHistory`, an unknown `#/<name>` in the URL, and Back to an entry without a hash, open the home route, so those visitors land somewhere other than the beginning. Opening the page without a hash does not: it starts at `0s` of the first timeline. The program still compiles. **Fix:** declare a route at `0s` in the first timeline before every other route, for example `route "intro" at 0s` as the first line of that timeline's body. See `map-routes`.

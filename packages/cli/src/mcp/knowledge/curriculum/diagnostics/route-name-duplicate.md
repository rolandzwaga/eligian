---
code: route-name-duplicate
---

**Cause:** an error: two routes in the program share one name. Eligius requires route names to be unique across all timelines, since `#/<name>` must open exactly one place; the error is on the later declaration and names the timeline of the first. **Fix:** give the later route its own name, or delete it if both mean the same place. See `map-routes`.

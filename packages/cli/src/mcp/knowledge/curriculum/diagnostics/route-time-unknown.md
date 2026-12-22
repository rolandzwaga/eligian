---
code: route-time-unknown
---

**Cause:** an error: the compiler cannot work out the time of a route (`route "<name>" at <time>`): a relative time (`+2s`) whose previous event has a run-time start, a label whose span is not known (it labels an event timed by a property chain), or a division by zero. A route needs a fixed position; no route is emitted at a guessed one. **Fix:** give the route a literal time (`at 5s`), a time constant (`at @beat`), or the label of an event whose times are literals. See `map-routes`.

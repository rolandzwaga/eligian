---
code: route-time-out-of-range
---

**Cause:** an error: a route's time is below 0 or after the end of its timeline. Eligius requires `0 <= position <= duration`; a route exactly at the duration is valid. A video or audio timeline ends with its file, when its length can be read. **Fix:** move the route inside the timeline (`at 0s` up to its last event's end or its explicit duration), or lengthen the timeline. See `map-routes`.

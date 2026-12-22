---
code: route-position-shared
---

**Cause:** an error: two routes on one timeline resolve to the same time. Eligius allows one route per position per timeline uri, so the later route gets the error, naming the earlier one. Two video or audio timelines with the same source share a uri, so their routes count together; the message names both timelines. **Fix:** move one route to another time, or delete it and use the earlier route's name. See `map-routes`.

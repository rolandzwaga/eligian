---
code: mark-time-out-of-range
---

**Cause:** an error: the time of a mark (`mark <name> at <time>`) is below 0 or after the end of its timeline: the end of the last event, or the explicit `duration`. A mark exactly at the end is valid. A video or audio timeline ends with its file, when its length can be read. **Fix:** move the mark inside the timeline, or lengthen the timeline.

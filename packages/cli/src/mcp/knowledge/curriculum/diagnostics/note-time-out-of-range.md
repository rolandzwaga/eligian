---
code: note-time-out-of-range
---

**Cause:** an error: the time of a note for the speaker (`note "<text>" at <time>`) is below 0 or after the end of its timeline, so the speaker view would never show it. A note exactly at the end is valid. A video or audio timeline ends with its file, when its length can be read. **Fix:** move the note inside the timeline, or lengthen the timeline.

---
code: note-time-unknown
---

**Cause:** an error: the compiler cannot work out the time of a note for the speaker (`note "<text>" at <time>`): it is relative (`+2s`) to an event timed at run time, uses the label of such an event, or divides by zero. **Fix:** give it a literal time (`at 39s`), a time constant (`at @beat`), or the label or mark of a moment whose time is known.

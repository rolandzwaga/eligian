---
code: event-start-negative
---

**Cause:** an event or the first item of a stagger starts before 0 seconds (`at -1s..5s`, or `@beat - 5s`, `intro.start - 3s` that comes out below zero). A timeline starts at 0. **Fix:** make the start 0 or later (`at 0s..5s`); with constants and labels, check the value the start resolves to.

---
code: unused-event-label
---

**Cause:** an event has a label (`as intro`) and no time refers to it. **Fix:** remove `as intro`, or write the time that should follow it: `at intro.end + 1s..`. To name a moment for the speaker view, use `mark`, which is never reported. Keep it only when the user wants that: see `findings`.

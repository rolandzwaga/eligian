---
code: event_argument_count_mismatch
---

**Cause:** the event action declares more parameters than the Eligius event supplies arguments, so the extra parameters (named in the message) are `undefined` at runtime. **Fix:** remove the extra parameters, keeping as many as the event provides (the `events` docs list each event's arguments). Declaring fewer parameters than the event supplies is fine. On a `broadcastEvent`: its list has fewer values than the action that listens has parameters, or than the engine needs (an error for `timeline-seek-request`, `request-timeline-uri` and `language-change`). **Fix:** give all of them, in the order of the parameters.

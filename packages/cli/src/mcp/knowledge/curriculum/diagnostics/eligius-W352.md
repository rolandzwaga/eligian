---
code: eligius-W352
---

**Cause:** Eligius' lint of the compiled configuration: an `on event "message"` has no topic, or one that is not a message of the program, so nothing starts it. **Fix:** write `on message <message> action <name>(…) [ … ]`, with a message that the program declares or imports. See `map-messages`.

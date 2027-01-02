---
code: eligius-E350
---

**Cause:** Eligius' lint of the compiled configuration: a `sendMessage` names a message that the program does not declare or import. In a program it is `unknown-message`; this one is in a library. **Fix:** write `send <message>(…)` in its place, which checks the name as you type and compiles to the same operation. See `map-messages`.

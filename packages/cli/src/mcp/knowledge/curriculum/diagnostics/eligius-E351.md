---
code: eligius-E351
---

**Cause:** Eligius' lint of the compiled configuration: the arguments of a `sendMessage` do not fit the declaration of the message: another number, or another type. What is written in the program is `message-argument-count` or `message-argument-type`; this one comes from a constant. **Fix:** write `send <message>(…)` in its place, which checks the arguments and compiles to the same operation. See `map-messages`.

---
code: message-without-channel
---

**Cause:** an error: the program sends or receives a message, or imports a library action that sends one, but has no `channel`. The engine would refuse to send. **Fix:** add `channel "<name>"` at the top level, with the same name in every program that takes part. See `map-messages`.

---
code: message-argument-count
---

**Cause:** an error: a `send` has more or fewer arguments than the message declares. The others would drop the message. **Fix:** pass the arguments that the message in the diagnostic lists, in that order. When the message needs another argument, change its declaration in the library; every `send` and `on message` of it is checked again. See `map-messages`.

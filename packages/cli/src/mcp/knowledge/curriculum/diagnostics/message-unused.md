---
code: message-unused
---

**Cause:** a warning: the program declares a message that it neither sends nor receives. **Fix:** remove it, or `send` it. When another program is to use it, declare it in a library that both import: messages of a library are never reported. See `map-messages`.

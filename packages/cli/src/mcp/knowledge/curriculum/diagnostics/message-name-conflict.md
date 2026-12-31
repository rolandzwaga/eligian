---
code: message-name-conflict
---

**Cause:** an error: two messages with the same name, from different libraries or from a library and the program, would be on one channel, and the name is all that tells them apart. An alias in the import does not help: it only changes the name in this program. **Fix:** rename one at its declaration, or use one declaration in both places. See `map-messages`.

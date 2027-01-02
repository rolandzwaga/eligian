---
code: unknown-message
---

**Cause:** a raw `sendMessage("<name>", [ … ])` names no message that the program declares or imports: an error. Or an `on event "message"` has no topic, or one that is no message of the program, so nothing starts it: a warning. **Fix:** write `send <message>(…)`, and `on message <message> action <name>(…) [ … ]`, which check the name as you type. On the channel a message has the name of its declaration, not the alias of an import. See `map-messages`.

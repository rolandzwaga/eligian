---
code: scenario-message-invalid
---

**Cause:** a scenario error: a `{ "message": "<name>", "args": [ … ] }` step sends a message that the program does not declare, or arguments of another number or type than its declaration. Eligius refuses it, and the scenario goes on. A program without a `channel` has no messages to receive. **Fix:** use the name and the types of `message <name>(<name>: <type>)`: a text for `string`, a number for `number`, true or false for `boolean`.

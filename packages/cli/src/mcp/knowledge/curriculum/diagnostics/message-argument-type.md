---
code: message-argument-type
---

**Cause:** an error: an argument of `send` is not of the type that the message declares, also through a constant or a typed parameter. The others would drop the message. **Fix:** pass a value of that type (`send question(2)`, not `send question("2")`), or change the declaration. An argument is a `string`, `number` or `boolean`, or one of a list of values (`"A" | "B"`); send an index or an id in place of an object. See `map-messages`.

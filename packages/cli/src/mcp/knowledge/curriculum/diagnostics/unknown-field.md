---
code: unknown-field
---

**Cause:** a warning: `@@card.titel` or `$operationdata.card.titel` reads a field that the value does not have, so it is undefined at runtime. The fields are known from a list or object in the program, also through a constant, from an annotation such as `cards: { title: string }[]`, and from the file that `loadJson("./cards.json")` reads. When only some of the items have the field, nothing is reported. **Fix:** use the name the message suggests, or add the field to the items or to the annotation. An object that a call writes with the wrong fields is `parameter_type`.

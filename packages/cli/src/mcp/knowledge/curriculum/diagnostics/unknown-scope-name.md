---
code: unknown-scope-name
---

**Cause:** `@@name` reads a name that nothing sets at that place: it is not the variable of a `for` around it (nor `@@item` in a `stagger`), and not a name of the engine's scope such as `@@currentItem`, `@@loopIndex` or `@@loopLength`. At runtime it has no value. The loop variable of a caller is not visible in the action it calls. **Fix:** use the variable of the loop (`@@id` in `for (id in ids)`), or pass the item to the action as an argument and read the parameter by its name, without `@@`. A constant is `@name`, with one `@`.

---
code: control_flow
---

**Cause:** raw `when` / `otherwise` / `endWhen` or `forEach` / `endForEach` calls do not pair up in one operation list: a closer without its opener, an `otherwise` that is not directly in a `when` or is its second one, blocks that cross, or a `when` / `forEach` never closed. Every list, each `if` branch and `for` or `with` body included, must balance on its own. **Fix:** write the DSL forms, which compile to balanced pairs: `if (cond) { … } else { … }` and `for (item in items) { … }`. Otherwise put the missing call in the same list.

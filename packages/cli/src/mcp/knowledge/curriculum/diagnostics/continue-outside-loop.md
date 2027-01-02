---
code: continue-outside-loop
---

**Cause:** `continue`, or a raw `continueForEach()`, is used outside a loop. It only works inside one. **Fix:** move it inside `for (item in items) { … }` (typically under an `if`), or remove it and use `if` / `else` to skip operations.

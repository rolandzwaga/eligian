---
code: selected-twice
---

**Cause:** two `selectElement` calls in a row, so nothing is done with the first element. Information, not a fault. **Fix:** remove the first, or put the operations for it between the two. To look inside the first element, give the second call `true`: `selectElement(".label", true)`.

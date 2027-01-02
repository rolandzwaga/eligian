---
code: controller-added-twice
---

**Cause:** the same `addController(…)` with the same settings is twice in one block, for the same selected element. Both run, so a click counts double and a label is written twice. **Fix:** remove one of them. When the second was meant for another element, select that element first: `selectElement("#other")`.

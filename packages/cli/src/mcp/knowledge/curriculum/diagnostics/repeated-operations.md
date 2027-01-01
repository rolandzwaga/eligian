---
code: repeated-operations
---

**Cause:** three or more operations in a row are also somewhere else, and only values differ; the message names the other places and the values. Information, not a fault. **Fix:** put them in one action with a parameter for each value that differs, and call it in every place; for a row of the same call on many elements, use `stagger … with`. Leave it when the places are alike by chance and will change apart.

---
code: duplicate-init-block
---

**Cause:** an error: the program has more than one `init [ … ]` block. A program has at most one; the compiler fails on the second one too. **Fix:** merge the operations into the first block, start list into start list and end list into end list, and delete the others.

---
code: class-removed-early
---

**Cause:** two events overlap and both add the same class to the same element; the end of the first takes the class away while the second still needs it. Information, not a fault. **Fix:** let one event have the class for the whole time, or let the second start where the first ends.

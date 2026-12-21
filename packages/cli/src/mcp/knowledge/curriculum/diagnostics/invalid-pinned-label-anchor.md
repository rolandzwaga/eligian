---
code: invalid-pinned-label-anchor
---

**Cause:** an error: the third argument of `addController("PinnedLabelController", target, anchor, translationKey?)` is neither a non-empty array of numbers (a point, `[0, 0, 1]`; its elements may be negated numbers, numeric constants `@c`, action parameters or `@@x`) nor a non-empty string (a named anchor, `"ISS"`). A constant element that holds something other than a number is reported at that element. **Fix:** pass a point (`[0, 0, 1]`) or an anchor name (`"ISS"`).

---
code: eligius-E342
---

**Cause:** Eligius' lint of the compiled configuration: a `tween` has neither `from` nor `to` (both are missing or `null`), so there is nothing to animate. **Fix:** give at least one: `tween({ opacity: 0 })` animates from it to the element's own style, `tween(null, { opacity: 0 })` towards it.

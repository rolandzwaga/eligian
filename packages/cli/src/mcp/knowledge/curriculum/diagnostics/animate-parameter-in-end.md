---
code: animate-parameter-in-end
---

**Cause:** a warning: `animateParameter` in an end block (an `at` end block, a sequence item's end block, `then [ … ]`, a stagger end block) or in `on leave` acts at most once, like `setParameter`: its binding is released at the next frame. **Fix:** use `setParameter(target, parameter, value)` to set the final value.

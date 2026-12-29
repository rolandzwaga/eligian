---
code: a11y-focus-trapped
---

**Cause:** the Tab key stays on this control, or in this part of the page, so what comes after it cannot be reached. Mostly a `keydown` listener that calls `preventDefault()` on every key, or `on key "Tab"`. **Fix:** let Tab through: only handle the keys that the listener is for.

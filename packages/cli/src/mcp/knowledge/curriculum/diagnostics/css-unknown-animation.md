---
code: css-unknown-animation
---

**Cause:** `animation` or `animation-name` has the name of `@keyframes` that do not exist in the stylesheets of the program, so nothing moves and no error shows. **Fix:** correct the name as the message suggests, or write the `@keyframes`. Movement needs a rule for `@media (prefers-reduced-motion: reduce)` too.

---
code: css-unknown-at-rule
---

**Cause:** a stylesheet of the program has an at-rule that CSS does not have, one or two letters away from one it has (`@keyframe`, `@meda`). Browsers skip it with everything in it, so an animation never runs or a small screen gets the wrong layout. **Fix:** write the name the message suggests, such as `@keyframes` or `@media`.

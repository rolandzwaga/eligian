---
code: a11y-reduced-motion-hides
---

**Cause:** at this position a text, image or control is shown, but not to who asked their system for less motion. Mostly a `prefers-reduced-motion` rule with `animation: none` for an element whose own style is `opacity: 0` or outside the page, so that only the animation brought it in. **Fix:** let the reduced rule show the end of the movement: `@media (prefers-reduced-motion: reduce) { .card { animation: none; opacity: 1; transform: none; } }`.

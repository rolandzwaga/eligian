---
source: accessibility
---

**Cause:** a rule of axe-core for WCAG 2.2 AA found this on the running page; `a11y-<rule>` is its name. The element can come from the layout, from an operation such as `setElementContent`, or from a controller. **Fix:** do what the message says at the element it names. Prefer the HTML element that is meant for it (`<button>`, `<nav>`, `<ul>` with `<li>`) over a `role`, and an `aria-*` attribute only where no element or text does it. The pattern per situation is in `accessibility`.

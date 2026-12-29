---
code: a11y-focus-not-visible
---

**Cause:** the Tab key goes to a control that nobody can see at this position: it has `opacity: 0`, no size, or is outside the page. Who uses the keyboard seems to lose their place. **Fix:** hide it with `visibility: hidden` next to `opacity: 0`, and show it with `visibility: inherit`, both in the transition (docs `css-conventions`). A slider or checkbox that something else is drawn for is not reported.

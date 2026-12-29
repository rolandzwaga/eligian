---
code: a11y-click-target-not-operable
---

**Cause:** `on click` is on an element that is no button, link or field, so the keyboard cannot reach it and a screen reader does not say that it can be clicked. **Fix:** make it a `<button type="button" id="…">` in the layout (the program stays the same) and take the button look away in the CSS where needed: `border: 0; background: none; font: inherit;`. In a list, the button goes inside the `<li>`. When a click goes to another address, use `<a href="…">`. An `on key` that does the same is not enough: nobody knows that it is there.

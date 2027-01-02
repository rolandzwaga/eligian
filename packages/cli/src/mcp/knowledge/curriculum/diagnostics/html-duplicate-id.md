---
code: html-duplicate-id
---

**Cause:** the page gets a second element with the same id: in the text of `setElementContent`, an id that the layout has already. `selectElement("#id")` then works on both or only the first. What the operation replaces does not count. **Fix:** use a class for what is there more than once, or another id. To show something else in an element that is there, select it and use `setElementText` or `setElementContent` without the element itself in the text.

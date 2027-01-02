---
code: selector_not_in_layout
---

**Cause:** no element of the layout HTML matches the selector (`#a > #b`, `span.card`, `li:nth-child(5)`), and nothing in the program makes one. An error, or a warning when the program puts elements in the page (`setElementContent`, a controller, a host module). `body` is around the layout, so `selectElement` does not find it. **Fix:** add the element to the layout, or change the selector to one that is there. What the program makes, sets or moves itself is left out of the comparison. Silence it only when another page's code makes the element, with that reason in the comment.

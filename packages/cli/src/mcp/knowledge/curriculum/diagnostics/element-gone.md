---
code: element-gone
---

**Cause:** an earlier step of the same block took the element out of the page: `removeElement()`, or `clearElement()` / `setElementText(…)` on the element around it. `selectElement` finds nothing then (an error), and `addClass` on a removed element changes nothing that can be seen (a warning). **Fix:** do what the element needs before it is removed, or hide it with a class instead of removing it: the event can be played again after a seek back, and then the element is not there. It counts per block: other events are not looked at.

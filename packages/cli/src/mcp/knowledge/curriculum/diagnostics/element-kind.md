---
code: element-kind
---

**Cause:** an error: the operation or controller only works with a certain kind of element, and the selector matches another one in the layout. `selectElement("#a") getFormData()` throws when `#a` is a `<div>`. The selection is followed through `target`, `with` and the actions that are called, so the operation can stand in another action: the message names it. **Fix:** select the right element (`#a form`, the `<input>` itself), or change the element in the layout: `setFocus` also takes an element with `tabindex="-1"`. A select before the operation counts: the last one wins.

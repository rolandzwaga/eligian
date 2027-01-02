---
code: selector_not_in_layout
---

**Cause:** a warning: the selector names an id or class that the CSS defines, but that is not in the layout HTML, and that no text, host module or HTML file of the program mentions. So no element has it, and the selector matches nothing. **Fix:** add it to the element in the layout, or change the selector to a name that is there. An element that the program makes itself, or a class that it sets with `addClass`, gives no warning. `--no-types` turns the check off.

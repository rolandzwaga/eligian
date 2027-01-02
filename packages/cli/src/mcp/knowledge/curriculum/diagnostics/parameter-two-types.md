---
code: parameter-two-types
---

**Cause:** a warning at a parameter without a type: the action uses it as a list or an object in one place (`for (item in items)`) and as a number or a text in another (`items * 2`), so no argument is right for both. **Fix:** give each its own parameter, or use the value that was meant in the second place. With a type (`items: array`) the wrong use itself is reported.

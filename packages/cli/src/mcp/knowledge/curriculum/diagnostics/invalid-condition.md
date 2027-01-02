---
code: invalid-condition
---

**Cause:** an error: the text of a raw `when("…")` or `evaluate({ name: "…" })` is no expression that the engine can read: a name without `$operationdata.` in front, a text without quotes, an operator without spaces around it, comparisons in a row (`1 < x < 3`), or parentheses that do not match. The message is that of Eligius' own parser. **Fix:** write `if (…) { … } else { … }`, or the expression where its value goes (`setElementText(n + 1)`), which compiles to a text that is always right, and takes parameters and constants by their names.

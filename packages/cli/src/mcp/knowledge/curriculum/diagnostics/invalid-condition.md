---
code: invalid-condition
---

**Cause:** an error: the text of a raw `when("…")` is no condition that the engine can read: an operand that is no number, text in single quotes, `true`, `false`, `null` or property chain, arithmetic, comparisons in a row (`1 < x < 3`), or parentheses that do not match. The message is that of Eligius' own parser. **Fix:** write `if (…) { … } else { … }`, which compiles to a text that is always right, and takes parameters and constants by their names.

---
code: runtime_concat_operand
---

**Cause:** an object or array literal, or a constant whose value is one, is part of an expression with a runtime value, e.g. `"items: " + [1, 2] + name` or `mode == ["a"]`. Only strings, numbers, booleans, `null` and runtime values can be. **Fix:** use the string or number you actually need (a literal, a constant, a property chain to the field), or pass the object or array as an argument of its own.

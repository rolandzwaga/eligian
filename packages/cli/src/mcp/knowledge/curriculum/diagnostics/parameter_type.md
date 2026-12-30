---
code: parameter_type
---

**Cause:** an argument has a type its parameter does not accept, e.g. a number for a selector. The message names both. An error for a literal argument of an operation; a warning when the type comes through a constant, an annotated parameter or an operator (`selectElement(@n)` with `const n = 5`), or when an action with annotated parameters is called in a block or an action. What is only known while playing is not checked. A string outside a parameter's list of allowed values (an easing, `insertionType`) is this error too. **Fix:** pass a value of the expected type at that position; arguments are positional, so a value in the wrong slot needs reordering. `eligian_operations` lists each parameter's type.

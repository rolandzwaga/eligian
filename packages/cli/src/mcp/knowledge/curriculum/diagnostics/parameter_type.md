---
code: parameter_type
---

**Cause:** an argument has a type its parameter does not accept, e.g. a number for a selector, or a string outside the allowed values (an easing, `insertionType`). The message names both types. An error for a literal argument of an operation, and for an action with annotated parameters that is an event itself (`at 0s..1s show(42)`). A warning when an operation gets the type through a constant, an annotated parameter or an operator, or when the action is called in a block or an action. Values only known while playing are not checked. **Fix:** pass a value of the expected type at that position, or correct the annotation (`unknown` takes anything); arguments are positional. `eligian_operations` lists each parameter's type.

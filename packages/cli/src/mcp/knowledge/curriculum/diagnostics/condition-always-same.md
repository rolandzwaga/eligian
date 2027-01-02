---
code: condition-always-same
---

**Cause:** a warning: the condition of an `if` is never true, or always: `n > 5 && n < 3`, `n != 3 || n != 4`, the same test again in an `else if`, or one that the `if` around it already did. So one of the branches never runs. A condition that is only a constant (`if (@debug)`) is a switch of yours, and is not reported. **Fix:** compare with the value that was meant; often `&&` should be `||`, or a copied `else if` still has the old value. When the condition is right, remove the `if` or the branch that never runs.

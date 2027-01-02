---
code: runtime_concat_context
---

**Cause:** an expression with a value that is only known while playing (a parameter, variable, system property or property chain, e.g. `"#" + id`, `n + 1`, `!visible`) is in a place where the compiler cannot put the operation that works it out: the list of a `for`, a const of the program. **Fix:** use it where that is possible: an operation argument (`selectElement("#" + id)`), an argument of an action, a condition of an `if`, a `with "#" + id { … }` selector, or a `const` inside an action (`const next = n + 1`). Consts of the program and times take constants only.

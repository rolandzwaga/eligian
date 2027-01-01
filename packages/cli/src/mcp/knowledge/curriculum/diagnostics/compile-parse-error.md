---
code: compile-parse-error
---

**Cause:** the program validated without errors, but the compiler could not parse or load its sources. Usually an imported library: it cannot be read or parsed, is not a `library` file, or the libraries import each other in a cycle. It is reported in the library, and a missing file or a cycle at the import. **Fix:** correct that place, run `eligian_check` on the library too, then check the program again.

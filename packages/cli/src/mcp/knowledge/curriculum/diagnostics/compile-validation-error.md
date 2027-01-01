---
code: compile-validation-error
---

**Cause:** the program itself validated without errors, but the compiler found a validation error while compiling: usually in an imported library, which a check of the program does not report. It is reported in the library. **Fix:** correct that place, run `eligian_check` on the library too, then check the program again.

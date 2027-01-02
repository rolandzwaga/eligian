---
code: unused-parameter
---

**Cause:** the operations of the action never read this parameter, by its name or as `$operationdata.<name>`. **Fix:** use it where the action has a fixed value now, or remove it here **and** the argument in every call. Keep it only when the user wants that: see `findings`.

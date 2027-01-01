---
code: unused-parameter
---

**Cause:** the operations of the action never read this parameter, by its name or as `$operationdata.<name>`. **Fix:** use it where the action has a fixed value now, or remove it here **and** the argument in every call. To keep it on purpose, write `// eligian-ignore unused-parameter -- <reason>` on the line above.

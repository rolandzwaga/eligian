---
code: unused-import
---

**Cause:** the program imports an action, or an HTML or shader file, and uses it nowhere. **Fix:** remove it from the import, or the whole import when it is the only one. When you meant to use it, the call is missing: look for an event that should call it. An action imported with `as` is used by its new name. To keep it on purpose, write `// eligian-ignore unused-import -- <reason>` on the line above.

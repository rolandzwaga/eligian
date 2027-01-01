---
code: unused-action
---

**Cause:** no event, action, handler or library import uses this action (a hint for a public action of a library, when a program in the checked folder imports the library but not this action). **Fix:** remove the action, or add the call that is missing. In a library that other projects use, a hint needs no change. To keep it on purpose, write `// eligian-ignore unused-action -- <reason>` on the line above.

---
code: eligius-E310
---

**Cause:** Eligius' lint of the compiled configuration: `requestAction` names an action that the configuration does not have. In a program it is `unknown-requested-action`; this one is in a library, where the name depends on the program; the message suggests close names when there are any. **Fix:** call the action by name with the unified call syntax (`fadeIn("#box")`), which the compiler checks and expands, instead of a raw `requestAction("…")`; otherwise correct the name to an action the program defines or imports.

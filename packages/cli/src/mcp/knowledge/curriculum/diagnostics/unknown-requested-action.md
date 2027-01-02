---
code: unknown-requested-action
---

**Cause:** an error: a raw `requestAction("<name>")` in a program names no action that it declares or imports (under the alias of the import), and no event action. The engine throws there. **Fix:** call the action by its name instead, `fadeIn("#box")`, which the compiler checks and expands; otherwise correct the name (the message suggests one). In a library, and for a name with a dot (`lib.fade`), the name depends on the program: Eligius' lint checks it (`eligius-E310`).

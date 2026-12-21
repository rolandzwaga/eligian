---
code: unknown-renderer
---

**Cause:** an error: the renderer argument of `addController("CanvasController", …)` (the first after the controller name) names no `renderer` declared in the program's `extensions` import, or is `""`. It is also given on a program's library import entry when an imported library action, or an action it calls, attaches such a `CanvasController`. At runtime the attach would fail with "could not retrieve renderer". **Fix:** correct the name (the message suggests one), or declare it (`extensions "./host.ts" { renderer Globe }`) and export it from the module (`export const renderers = { Globe }`).

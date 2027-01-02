---
code: host-module-mismatch
---

**Cause:** a declaration in `extensions "./host.ts" { … }` says something else than the TypeScript of the module: the name is not in the exported `operations`, `controllers`, …, a parameter has another type or is not in the operation data that the function takes, it can be left out here but not there, or the result differs. **Fix:** decide which of the two is right. The quick fix writes the type of the module into the declaration; otherwise change the module, or export what is missing. What TypeScript cannot tell (`any`, a `Record`) is never reported.

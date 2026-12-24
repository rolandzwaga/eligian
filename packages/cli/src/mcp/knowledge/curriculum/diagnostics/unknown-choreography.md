---
code: unknown-choreography
---

**Cause:** an error: `runChoreography("…")` names no `choreography` declared in the program's `extensions` import. It is also given on a library import entry when an imported library action, or an action it calls, runs such a choreography. At runtime the operation would fail. **Fix:** correct the name (the message suggests one), or declare it (`extensions "./host.ts" { choreography Hop }`) and export the class from the module (`export const choreographies = { Hop }`).

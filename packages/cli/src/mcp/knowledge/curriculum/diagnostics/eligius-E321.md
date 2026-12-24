---
code: eligius-E321
---

**Cause:** Eligius' lint of the compiled configuration: `runChoreography` names a choreography that the host module does not declare. A literal name is already reported as `unknown-choreography`; this one comes from a constant. **Fix:** correct the value of the constant, or declare the choreography in the `extensions` block and export it under `choreographies`.

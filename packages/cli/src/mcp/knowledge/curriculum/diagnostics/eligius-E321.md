---
code: eligius-E321
---

**Cause:** Eligius' lint of the compiled configuration: `runChoreography` names a choreography that the host module does not declare. In a program it is `unknown-choreography`; this one comes from a constant in a library. **Fix:** correct the value of the constant, or declare the choreography in the `extensions` block and export it under `choreographies`.

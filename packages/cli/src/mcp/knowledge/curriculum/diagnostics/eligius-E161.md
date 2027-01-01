---
code: eligius-E161
---

**Cause:** Eligius' lint of the compiled configuration: a `setData` key writes a field of `$scope` that says how the action was started (`action`, `rootAction`, `automatic`, `bySeek`, `runId`, `services`). These are read-only, so the operation throws and the action stops there. **Fix:** store your own value under `$scope.variables.<name>`, as the message suggests, or under `$operationdata.<name>` / `$globaldata.<name>`.

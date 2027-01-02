---
code: invalid_setdata_target
---

**Cause:** a key of the `setData({ … })` object does not name a target Eligius accepts, so Eligius would throw "Unrecognized target" at runtime. Or Eligius does not let it be written: the run context (`$scope.action`, `rootAction`, `automatic`, `bySeek`, `runId`, `services`) is read-only. A warning for what the engine runs a list with (`$scope.loopIndex`, `currentIndex`, …): writing it breaks the list. A key must be `$operationdata.<path>`, `$globaldata.<path>` or `$scope.<path>`. **Fix:** when only the `$` is missing, the quick fix adds it (`data.fixedKey`): `"operationdata.name"` becomes `"$operationdata.name"`. Otherwise rewrite the key with one of those three targets, and keep values of your own in `$scope.variables.<name>` or `$globaldata.<name>`.

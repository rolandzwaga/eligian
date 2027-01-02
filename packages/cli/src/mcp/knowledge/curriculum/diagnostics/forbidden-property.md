---
code: forbidden-property
---

**Cause:** an error: a property chain (`$operationdata.…`, `$globaldata.…`, `$scope.…`, `@@…`, also as a text such as `"$globaldata.a"`) goes through `__proto__`, `prototype` or `constructor`. The engine refuses to read those, whatever they are a property of. **Fix:** give the property another name, also in the data that it comes from. For a key of `setData` it is `invalid_setdata_target`.

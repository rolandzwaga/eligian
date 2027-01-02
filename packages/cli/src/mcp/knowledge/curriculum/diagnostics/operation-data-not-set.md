---
code: operation-data-not-set
---

**Cause:** `$operationdata.<name>` is read, and no operation before it in the block left that name: a misspelled name, an erased value, or one of another block, which starts with nothing. An action gets what its caller has; then the message is at the call. **Fix:** use the name that the operation leaves (`eligian_operations` lists the outputs), read it before it is erased, or set it with `setOperationData`. Another block reads it from `$globaldata`. *can have no value*: it is only set in an `if`, or in a loop that may not run; read it there, or give it a value before. Not reported after `customFunction`, an operation of the host, or `setOperationData` with a computed object.

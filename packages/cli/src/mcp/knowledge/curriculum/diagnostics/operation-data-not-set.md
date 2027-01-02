---
code: operation-data-not-set
---

**Cause:** `$operationdata.<name>` is read, and on no path an operation before it in the block left that name: a misspelled name, a value that an operation erased, or a value of another block. Each block of an event starts with nothing. An action gets what its caller has; then the message is at the call. A warning: the read gives `undefined`, and Eligius goes on. **Fix:** use the name that the operation leaves (`eligian_operations` lists the outputs), read it before it is erased, or set it with `setOperationData`. What one block hands to another goes in `$globaldata` (`setGlobalData`). Not reported after `customFunction`, an operation of the host, or `setOperationData` with a computed object.

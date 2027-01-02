---
code: operation-data-type
---

**Cause:** the operation reads `$operationdata.<name>`, which an earlier operation in the block left, and what is there has the wrong type: `setOperationData({ arrayData: "abc" }) sortArray()`. An error when Eligius throws, which a comment cannot silence, otherwise a warning. `invokeObjectMethod` needs an object with methods, such as a controller: a text, a list, an element and an object that is written in the program have none. **Fix:** put the right value there, by the operation that gives it (`selectElement`, `loadJson`, `getControllerInstance`) or with `setOperationData`:

```eligian
setOperationData({ arrayData: ["b", "a"] })
sortArray()
```

---
code: unreachable-operation
---

**Cause:** a warning: an operation stands after a `break` or a `continue` in the same block, so it never runs. **Fix:** put it before the `break`, or put the `break` in an `if`:

```eligian fragment
for (n in [1, 2, 3]) {
  if (@@n == 2) { break }
  log(@@n)
}
```

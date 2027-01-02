---
code: variable-not-set
---

**Cause:** `$scope.variables.<name>` is read, and nothing in the program sets a variable with that name: no `setVariable("<name>", …)` and no `setData({ "$scope.variables.<name>": … })`. The value is `undefined`. **Fix:** correct the name, or better: use a `const` in the action, which the compiler checks.

```eligian
action show(points: number) [
  const total = points * 2
  setElementText(@total)
]
```

Silent when the code of the `extensions` module has the name.

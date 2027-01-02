---
code: global-data-not-set
---

**Cause:** `$globaldata.<name>` is read, and nothing in the program sets that name: no `setData({ "$globaldata.<name>": … })` and no `setGlobalData`, also not in the library actions it uses. The value is `undefined`, so a condition is never true and a text shows nothing. As a warning: it is set, but only later than this read. **Fix:** correct the name, or set it first: a start value goes in `init`. A `const` is no global data: write `@name`.

```eligian
init [ setData({ "$globaldata.score": 0 }) ]
```

Silent when the code of the `extensions` module has the name. Only when a page of the user's own sets it: `-- <reason>`, and ask first.

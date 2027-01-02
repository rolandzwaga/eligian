---
code: html-script
---

**Cause:** the text of `setElementContent` has a `<script>`. It runs each time the operation runs, also after a seek, outside the timeline, and nothing stops it. **Fix:** put the code in an operation of a host module, which gets its values as parameters and can be undone in the end block.

```eligian fragment
extensions "./host.ts" { operation showMap(city: string) }
```

---
code: interactions-conflict
---

**Cause:** two interactions in one block have the same event and element, or the same key, and the second undoes the first: `play` and then `pause`. Both run at each click, so only the last one has an effect. **Fix:** for a button that plays and pauses in turn, write one `toggle`. Otherwise remove one of the two, or give them their own button.

```eligian fragment
on click "#play" toggle
```

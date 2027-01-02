---
code: smoke-no-value
---

**Cause:** a smoke warning: an operation reads `$globaldata.<name>`, and nothing has set it at that moment. The operation then works with an empty value. Often what sets it runs later, or only after a click. **Fix:** set a value to begin with in `init`: `setData({ "$globaldata.score": 0 })`.

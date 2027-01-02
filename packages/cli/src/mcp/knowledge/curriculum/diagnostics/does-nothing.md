---
code: does-nothing
---

**Cause:** an event or an action without operations. Information, not a fault. **Fix:** write what it must do, or remove it with its calls. An empty event that only makes the timeline longer is not needed: `timeline "main" in "#stage" using raf duration 10s`.

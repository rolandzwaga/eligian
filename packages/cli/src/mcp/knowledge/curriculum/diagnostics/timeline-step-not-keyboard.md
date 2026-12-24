---
code: timeline-step-not-keyboard
---

**Cause:** the header of a timeline that is not a `keyboard` timeline has a `step` (`using raf step 5s`). Only the arrow keys move in steps. **Fix:** remove `step`, or change the provider if the arrow keys should drive this timeline: `using keyboard step 5s`.

---
code: timeline-step-invalid
---

**Cause:** the `step` of a `keyboard` timeline is zero or less, or a relative time (`step +5s`). It is a length: how far one press of an arrow key moves the position. **Fix:** give a positive time (`using keyboard step 5s`), or remove `step` for one second per press. With a constant (`step @slide`), check the value it resolves to.

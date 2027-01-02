---
code: interaction-twice
---

**Cause:** the same interaction is in the block twice, such as two times `on click "#next" pause`, so one click does it twice. Information, not a fault. **Fix:** remove one. For two different things on one click, use an action that does both: `on click "#next" run both()`.

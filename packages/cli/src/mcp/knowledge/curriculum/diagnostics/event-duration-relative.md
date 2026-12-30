---
code: event-duration-relative
---

**Cause:** a duration (after `for`, also in a `sequence` or `stagger`) or the delay of a `stagger` is a relative time: `at 2s for +2s`, `stagger +200ms …`. A `+` time is an offset from the previous event, not a length. **Fix:** write the length without the sign, `at 2s for 2s`, `stagger 200ms …`; relative times belong in the start (`at +0s for 3s`).

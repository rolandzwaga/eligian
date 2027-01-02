---
code: milliseconds-expected
---

**Cause:** a number of 10 or less where the operation or controller takes milliseconds: `wait(2)` and `animate({ opacity: 1 }, 2)` are over at once. Information, not a fault. **Fix:** write the time with its unit, which the compiler converts to what the operation takes: `wait(2s)`, `animate({ opacity: 1 }, 500ms)`.

---
code: parameter-two-units
---

**Cause:** an action gives the same parameter to one operation that counts in milliseconds (`wait`, `animate`) and to one that counts in seconds (`tween`), so no number is right for both. Uses that exclude each other, in the two blocks of one `if`, are fine. **Fix:** a parameter for each, and call the action with units, so that the compiler converts them: `show(500ms, 500ms)`.

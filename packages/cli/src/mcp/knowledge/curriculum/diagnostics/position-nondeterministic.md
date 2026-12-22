---
code: position-nondeterministic
---

**Cause:** a smoke `--determinism` error: at a boundary or route position, an element's class, text, style or visibility differs between linear play and a straight seek (`fresh`), a seek back from the end (`end-back`) or a jump to the route on a fresh page (`route`). Usually a range adds a class (or sets text or style) and its end block does not undo it. `expected` is the linear value; `actual` holds the other paths (`route` only at a route's position). **Fix:** give the range the inverse end block (`addClass` ↔ `removeClass`, restore the text or style), or use a range-shaped `target`. Give what a later route needs on screen an open range (`at 5s..`).

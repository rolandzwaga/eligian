---
code: position-nondeterministic
---

**Cause:** a smoke `--determinism` error: at a boundary or route position, an element's class, text, style or visibility differs between linear play and a straight seek (`fresh`), a seek back from the end (`end-back`) or a jump to the route on a fresh page (`route`). Usually a range's end block does not undo what its start did. `expected` is the linear value, `actual` the others. **Fix:** give the range the inverse end block (`addClass` ↔ `removeClass`, restore the text or style), and make the range as long as the state must be seen: an open range (`at 5s.. [ start ] [ end ]`) for what stays until the timeline is left. Do not undo it in a later range.

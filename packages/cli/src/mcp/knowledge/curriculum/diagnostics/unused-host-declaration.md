---
code: unused-host-declaration
---

**Cause:** the `extensions` block declares an operation, controller, function, renderer or choreography that neither the program nor its libraries use. **Fix:** remove the declaration, or use it: an operation by a call, the others by their name as a text (`addController("Confetti", 20)`). Keep it only when the user wants that: see `findings`.

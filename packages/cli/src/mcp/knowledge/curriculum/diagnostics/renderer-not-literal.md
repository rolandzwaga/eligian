---
code: renderer-not-literal
---

**Cause:** an error: the renderer argument of a `CanvasController` is not a string literal (a constant, a parameter, an expression), so it can be neither checked against the declarations nor registered in the bundle. **Fix:** write the declared name as a literal. A library action that receives the renderer as a parameter should attach the canvas in the program instead.

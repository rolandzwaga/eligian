---
code: unknown-parameter-target
---

**Cause:** a warning: the first argument of `setParameter` / `animateParameter` names no target that a `CanvasController`, `LottieController` or `CssParameterController` in the program (or in a library it imports) declares as its `target` argument. A host may register the target itself (a host controller's `addParameterTarget`, or the host's own code), so this is a warning, and none is given when the program calls a host controller or passes a non-literal `target`. It is also given for `PinnedLabelController`'s `target` that no `CanvasController` declares. **Fix:** correct the name (the message suggests one), or add the controller with that `target`: `addController("CanvasController", "Globe", "globe")`, or `addController("CssParameterController", "race")` for CSS variables.

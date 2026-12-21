---
code: shader-outside-renderer-options
---

**Cause:** an error: a shader reference `@<shader>` is used outside the `rendererOptions` object (argument 3) of `addController("CanvasController", …)`. Templates are not sanitised and must only reach a renderer, so host operations, host controllers, action calls, `const`, expressions and conditions do not take one. **Fix:** move the reference into `rendererOptions`, e.g. `addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag })`.

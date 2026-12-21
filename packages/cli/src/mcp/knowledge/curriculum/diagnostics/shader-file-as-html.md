---
code: shader-file-as-html
---

**Cause:** an error: a shader file is used as HTML, by `layout "./globe.frag"` or `import x from "./globe.frag" as html`, so its source would be inserted into the DOM. **Fix:** import it as a shader, `import x from "./a.frag"` without `as`, and use `@x` in the `rendererOptions` of `addController("CanvasController", …)`.

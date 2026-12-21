---
code: shader-import-error
---

**Cause:** an error: a shader import (`import globeFrag from "./globe.frag"`, a `.vert` or `.glsl` file, or `as shader`) cannot be used: its file is missing, is a directory, or cannot be read. The message gives the path it looked for. **Fix:** put the file at that path or correct the string (relative to the `.eligian` file, starting with `./` or `../`).

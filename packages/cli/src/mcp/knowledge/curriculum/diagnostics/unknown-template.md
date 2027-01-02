---
code: unknown-template
---

**Cause:** an error: an argument is a text that starts with `template:`, which the engine reads as the name of a template. The only templates of a program are its shader imports (`template:shader/globe.frag` for `"./globe.frag"`), and this is none of them, so the engine does not start. **Fix:** import the shader and write `@name` in place of the text. For a text to show, start it in another way. See `map-shaders`.

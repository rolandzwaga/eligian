---
code: library_invalid_content
---

**Cause:** a `library <name>` file contains something that cannot be in a library. A library holds only `import { … } from "./other.eligian"` lines, `action` / `endable action` definitions (optionally `private`) and `message` declarations; timelines, constants and `styles` or `layout` imports are not allowed, and the parser usually reports them first. **Fix:** move the other declarations into the program that imports the library and keep only actions and messages in the library.

---
code: unused-locale-key
---

**Cause:** nothing names this translation: not the program, a layout, a data file or a host module. **Fix:** remove it from every language, or give it to the `LabelController` that is missing. A key that is put together counts by its fixed part (`"menu." + id` uses `menu.home`). JSON has no comments, so keep one by naming it in a comment of the program: `// set by the host: menu.beta`.

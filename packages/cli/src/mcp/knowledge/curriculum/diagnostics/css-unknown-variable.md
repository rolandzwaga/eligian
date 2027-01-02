---
code: css-unknown-variable
---

**Cause:** `var(--accent)` in a stylesheet or a style operation, and nothing sets `--accent`: no rule, no `setStyle`, no `CssParameterController`, no layout or host code. The property then has no value. Or the other way round: `setStyle({ "--acent": … })` sets a name that nothing reads, and a similar one is read. **Fix:** correct the name as the message suggests, or set it where it holds for every element that reads it: `:root { --accent: #c22; }`. When something outside the project sets it, give a value to fall back on: `var(--accent, #c22)`.

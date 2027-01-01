---
code: ignore-invalid
---

**Cause:** an `eligian-ignore` comment names no code, or one that it cannot silence. **Fix:** name one or more `unused-*` codes: `// eligian-ignore unused-action, unused-constant -- <reason>`. Other warnings cannot be silenced: correct what they report.

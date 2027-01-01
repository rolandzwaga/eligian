---
code: unused-constant
---

**Cause:** nothing reads the constant, as `@name` or as `$globaldata.name`. **Fix:** remove it, or use it where its value is written out: two seconds as `2s` beside an unused `const beat = 2s` is usually a forgotten `@beat`. To keep it on purpose, write `// eligian-ignore unused-constant -- <reason>` on the line above.

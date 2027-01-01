---
code: ignore-invalid
---

**Cause:** an `eligian-ignore` comment names no code, or one that an Eligian file cannot have. **Fix:** name one or more codes of warnings, exactly as the check prints them: `// eligian-ignore unused-action, class-never-removed -- <reason>`. An error cannot be silenced, nor a finding in a stylesheet or layout. Correct what a warning reports; the comment is only for what has to stay as it is.

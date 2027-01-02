---
code: ignore-invalid
---

**Cause:** an `eligian-ignore` comment that does nothing: it names no code, a code that an Eligian file cannot have, an error that cannot be silenced, or an error without a reason. **Fix:** remove the comment and correct what the finding reports. Silencing is no fix. Only for a finding that is not true, and when the user agrees, the comment names the code exactly as the check prints it, and why: see `findings`.

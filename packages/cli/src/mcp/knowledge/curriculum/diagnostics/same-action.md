---
code: same-action
---

**Cause:** two programs have an action with the same parameters and the same operations. Information, not a fault. **Fix:** move it to a library (`library shared`), and import it in both: `import { show } from "./shared.eligian"`. Programs that must stay one file each, such as examples to copy, can keep their own.

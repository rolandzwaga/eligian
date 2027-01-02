---
code: result-not-used
---

**Cause:** an operation that only gives a value, such as `getTextContent` or `calc`, and nothing reads that value. Information, not a fault. **Fix:** read it in an operation after it, in the same block: `setElementText($operationdata.textContent)`. Otherwise remove the operation. The message names the field. What an action puts there is gone when the action ends, so read it in that action.

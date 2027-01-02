---
code: smoke-selector-miss
---

**Cause:** a `selectElement` matched no element at the moment that it ran, so the operations after it had nothing to act on. It has the place of the `selectElement`, and when that is in an action, where the action was called. An error in strict mode (`eligian smoke --strict`; `eligian_smoke` is strict by default), otherwise a warning. **Fix:** add the element to the layout HTML, correct the selector, or make sure the operation that creates the element runs before the selection. `setElementContent` on an element around it removes what was in it.

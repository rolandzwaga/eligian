---
code: animate-parameter-placement
---

**Cause:** an error: `animateParameter` is outside a timeline action's start operations: in an `action` body (also one a timed event calls, since a call starts the action as an action of its own via `requestAction` + `startAction`), in an endable action, or in an event action. Eligius throws there at runtime. **Fix:** put it directly in the start block of an `at` event: `at 2s..6s [ animateParameter(…) ]`.

---
code: eligius-E320
---

**Cause:** Eligius' lint of the compiled configuration: an `addController("CanvasController", …)` names a renderer that the host does not register; the message suggests close names when there are any. **Fix:** correct the first argument after `"CanvasController"` to a renderer the host registers. Eligian cannot declare renderers in an `extensions` block yet, so a CanvasController does not work from Eligian today: see the `CanvasController` card in `controllers` for what to use instead.

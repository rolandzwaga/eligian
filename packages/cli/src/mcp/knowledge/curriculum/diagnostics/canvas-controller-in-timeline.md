---
code: canvas-controller-in-timeline
---

**Cause:** a warning: `addController("CanvasController", …)` is in a timeline event (`at`, `sequence`, `stagger`, its start or end list, also inside `for` / `if` / `with`). There it is attached again on every loop wrap and backward seek, a browser keeps only about 16 live WebGL contexts, and `engine.init()` waits for a renderer's setup only in `init`. `on enter` / `on leave`, actions and `init` are not warned. **Fix:** move the `selectElement` and the `addController` into the program's `init [ … ]` block (the editor's quick fix *Move to init* does it when the call has literal or program-constant arguments); `destroy()` detaches it, so no `removeControllerFromElement` is needed.

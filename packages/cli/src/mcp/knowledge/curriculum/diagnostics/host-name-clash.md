---
code: host-name-clash
---

**Cause:** an error: two declarations of different kinds in one `extensions` import share a name, or a renderer or choreography is named like an Eligius operation or controller (`CanvasController` and `PinnedLabelController` included). Eligius keeps one namespace for operations, controllers, functions, renderers and choreographies and rejects the registration, even with `override`. **Fix:** rename one declaration and its export in the host module.

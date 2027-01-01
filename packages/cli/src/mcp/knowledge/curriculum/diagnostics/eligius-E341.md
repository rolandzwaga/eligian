---
code: eligius-E341
---

**Cause:** Eligius' lint of the compiled configuration: a `tween` has no `duration` in an open event (`at 5s..`), or a var that is refused (a callback such as `onComplete`, a plugin key such as `motionPath`) and that only the compiled program shows. A refused var that is written in the program is `parameter_type`. **Fix:** use only timing keys, GSAP's transform names, `autoAlpha`, CSS properties, CSS variables and `attr`; put the timing in `to`; give an open event's tween a `duration`. What needs a plugin goes in a choreography (`map-gsap-animations`).

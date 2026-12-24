---
code: eligius-E341
---

**Cause:** Eligius' lint of the compiled configuration: a `tween` has a var that is refused (a callback such as `onComplete`, a plugin key such as `motionPath`), a timing key in `from` while there is a `to`, or no `duration` in an open event (`at 5s..`). **Fix:** use only timing keys, GSAP's transform names, `autoAlpha`, CSS properties, CSS variables and `attr`; put the timing in `to`; give an open event's tween a `duration`. What needs a plugin goes in a choreography (`map-gsap-animations`).

---
code: animate-parameter-open-range
---

**Cause:** a warning: `animateParameter` in `on enter` ramps over the whole timeline, because its action runs from 0 to the timeline's end; on a timeline without a finite duration the value stays at `from`. **Fix:** move it to the start block of an `at` event over the range the ramp should take: `at 2s..6s [ animateParameter(…) ]`.

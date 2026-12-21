---
code: animate-parameter-open-range
---

**Cause:** a warning: `animateParameter` in `on enter`, or in the start block of an open range (`at 5s.. [ … ]`, open stagger items), ramps up to the timeline's end, because its action has no end before it; on a timeline without a finite duration the value stays at `from`. **Fix:** move it to the start block of an `at` event over the range the ramp should take: `at 2s..6s [ animateParameter(…) ]`.

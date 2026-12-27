---
code: event-ends-after-timeline
---

**Cause:** a warning: the event ends after the timeline's `duration` header (`duration 10s` with `at 8s..12s`), so its end operations never run. In a `stagger` every item gets the whole `for` time after its own start, so the last items end later than the first. **Fix:** for something that stays until the timeline is left, leave the end out: `at 8s.. [ start ] [ end ]`, or `stagger 1s [items] at 2s.. [ start ] [ end ]`; the end operations then run when the timeline is left. Do not stretch the range or the `duration` for it. For an event that must end in time: end it at or before the duration, or raise the `duration`.

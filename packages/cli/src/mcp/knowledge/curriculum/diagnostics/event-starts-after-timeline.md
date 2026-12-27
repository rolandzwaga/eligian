---
code: event-starts-after-timeline
---

**Cause:** a warning: the event starts after the end of its timeline, which playing and seeking never reach, so it never starts. Without a `duration` in its header a timeline ends with the last event that has an end; an open range (`at 6s..`) and open stagger items do not make it longer. **Fix:** give the header a `duration` that leaves time to see it: `timeline "main" in "#stage" using raf duration 10s { … }`. Do not give the open range an end for this.

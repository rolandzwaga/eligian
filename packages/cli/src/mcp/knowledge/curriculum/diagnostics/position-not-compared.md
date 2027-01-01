---
code: position-not-compared
---

**Cause:** a smoke `--determinism` warning: these parts of these elements (class, text, style or visibility) still changed 3 s after a jump, on a timeline that stood still. Something moves them that does not follow the position: a timer or a clock of a host module, or an endless loop. They are left out of the comparison; everything else is compared. **Fix:** none is needed for something that should always move. When it should follow the presentation, compute it from the position (a frame parameter, `animateParameter`, a renderer that reads the position) instead of from a timer.

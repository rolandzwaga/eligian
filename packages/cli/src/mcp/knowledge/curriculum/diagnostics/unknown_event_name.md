---
code: unknown_event_name
---

**Cause:** `on event "<name>"` names neither one of Eligius' events nor an event that this program broadcasts itself. **Fix:** use one of the suggested names (the `events` docs list every Eligius event). For an event of your own, broadcast it in the program or in a library action that it uses: `broadcastEvent([], "<name>")` (the event name is the second argument; a constant will do). It is a warning when a name is only known while playing, and silent when the code of the host module (`extensions`) has the name.

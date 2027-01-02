---
code: smoke-event-not-heard
---

**Cause:** a smoke warning: a `broadcastEvent` ran while nobody listened to that event and topic. The name or the topic differs from that of the `on event`, or the controller that listens was not added yet, or already removed. **Fix:** write the same name and topic on both sides. Remove a broadcast that nothing needs.

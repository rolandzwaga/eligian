---
code: event-not-sent
---

**Cause:** an `on event` with a topic that no broadcast has, or without one while the event is only broadcast with a topic. So its action never runs. The engine broadcasts its own events without a topic: `on event "timeline-play" topic "nav"` only hears a `broadcastEvent([], "timeline-play", "nav")` of the program. **Fix:** remove the topic, or use the same one in `broadcastEvent`. Two actions for one event need no topic.

```eligian
on event "timeline-play" action onPlay() [ log("playing") ]
```

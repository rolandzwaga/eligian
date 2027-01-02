---
code: event-not-heard
---

**Cause:** `broadcastEvent([…], "<name>")` broadcasts an event that no `on event` of the program has, and that is no event of Eligius, so nothing happens. Or the topic differs: `on event "a"` does not hear a broadcast with a topic, and `on event "a" topic "t"` hears only that topic. **Fix:** use the same name and topic on both sides, or remove a broadcast that nothing needs.

```eligian
on event "answered" topic "quiz" action onAnswer(text: string) [ log(text) ]
action answer() [ broadcastEvent(["A"], "answered", "quiz") ]
```

Silent when the code of the host module (`extensions`) has the name.

---
code: send-runtime-argument
---

**Cause:** an error: an argument of the verb `send` (`on click "#a" send vote(…)`) is only known while the presentation runs: a parameter, a loop item or data. The listener stores its arguments when it is attached. **Fix:** use a literal or a constant, or let the listener `run` an action that sends:

```
action answer(choice: string) [ send vote(choice) ]
… on click "#a" run answer("A")
```

See `map-messages`.

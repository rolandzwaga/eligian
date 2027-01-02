---
code: longer-than-event
---

**Cause:** a `wait`, `animate` or `tween` takes longer than the event that starts it, alone or with the steps before it. A `wait` or `animate` goes on after the event's end, and the end block waits for it; a `tween` is cut off. Found through actions too, when the numbers are written in the program. **Fix:** a longer event or a shorter duration. A time constant keeps the two together:

```eligian
const beat = 2s
action show(ms) [ selectElement("#box") animate({ opacity: 1 }, ms) ]
timeline "main" in "#stage" using raf { at 0s for @beat show(@beat / 2) }
```

On purpose: `// eligian-ignore longer-than-event`. `--no-types` turns it off.

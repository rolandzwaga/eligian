---
code: position-out-of-range
---

**Cause:** the position of `seek <time>` (in its own timeline) or `navigate "<timeline>" at <time>` is below 0 or after the end. An error for `seek`, which Eligius ignores; a warning for `navigate`, which goes to the start or end. An event without an end does not make a timeline longer. In an action, a `seek` is reported when no timeline of the program has the position; for a library, at the `import`. **Fix:** a position inside the timeline, a longer timeline (`using raf duration 10s`), or better an event or mark instead of a number:

```eligian
on enter [ on click "#again" seek reveal.start ]
```

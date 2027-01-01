---
code: operation-place
---

**Cause:** an operation stands in a list where it does not work. `tween` and `runChoreography` belong to the time of a timeline event: in an action, an event action or the `init` block they throw, in an end block they do nothing. **Fix:** write them in the start block of the event itself, `at 1s..2s target "#a" [ tween({ x: 100 }) ] [ ]`, or in `on enter`. For an exit animation, add an event of its own. In an action use `animate` or a CSS class with a transition.

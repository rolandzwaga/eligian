---
code: eligius-E340
---

**Cause:** Eligius' lint of the compiled configuration: `tween` or `runChoreography` is outside the start operations of a timeline event: in an `action` (also one that a timed event calls), an event action, the `init` block, or in end operations. It has no timeline position to follow there. **Fix:** write it directly in the start block of an `at` event, on that event's selection. For an exit animation use an event of its own (`at 6s..7s target "#title" [ tween(null, { autoAlpha: 0 }) ]`), not the end block.

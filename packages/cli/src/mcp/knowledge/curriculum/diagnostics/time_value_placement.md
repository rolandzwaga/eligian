---
code: time_value_placement
---

**Cause:** a time with a unit (`7s`, `500ms`) stands where no time is asked for: in the text of `log`, in a condition, in an object that is stored, or in an action's `const`. **Fix:** write a plain number there. A time with a unit works as the value of a program-level `const` (`const beat = 7s`), in times (`at 2s..5s`), and as an argument that an operation uses as a time, also through an action: `wait(500ms)`, `animate({ opacity: 1 }, 1s)`, `tween(null, { x: 5, duration: 500ms })`. The compiler converts it to the unit of the operation.

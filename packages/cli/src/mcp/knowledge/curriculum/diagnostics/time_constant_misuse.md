---
code: time_constant_misuse
---

**Cause:** a time constant (`const beat = 7s`, used as `@beat`) stands where no time is asked for, such as the text of an element or a condition. **Fix:** use it in times (`at @beat for 2s`, `sequence` and `stagger` times, the timeline `duration`), in another program-level constant, or as an argument that an operation uses as a time, also through an action (`wait(@beat / 2)`, `show(@beat)`): the compiler converts it to the unit of the operation. For anything else, declare a separate number constant.

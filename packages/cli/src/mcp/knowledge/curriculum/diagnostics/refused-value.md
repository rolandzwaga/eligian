---
code: refused-value
---

**Cause:** the value has the right type, but the operation or controller cannot use it: an empty selector, `math([1], "rond")`, a date that is none, `onclick` in `setElementAttributes`, `animate({ color: "red" })` (jQuery only counts numbers), `formatDate("yyyy")`, an invalid `pattern`, tags in `setElementText`. Eligius throws, or does nothing. The message says why, and through which action. An error, which a comment cannot silence; a warning when the value is useless but nothing fails. **Fix:** give what the message asks for. Code goes in `on click … run`, never in an attribute; a color or `transform` moves with `tween` or a CSS transition.

```eligian
on click "#box" run show("#box")
```

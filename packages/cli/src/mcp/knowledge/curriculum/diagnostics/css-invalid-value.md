---
code: css-invalid-value
---

**Cause:** a property gets a value it does not take (a typo in a unit or a keyword, a missing unit, a wrong color), in a stylesheet or in `setStyle`, `animate` or `tween`, so browsers skip it. **Fix:** correct the value; the message shows what the property takes when that is short. A length other than 0 needs a unit: `width: 10px`. In `setStyle` only widths, heights, margins, paddings, borders and positions take a bare number as pixels; `fontSize: 20` does nothing, `"20px"` does. `opacity` goes from 0 to 1. When the value is right but very new: `@supports (property: value) { … }` in a stylesheet, `// eligian-ignore css-invalid-value` in a program.

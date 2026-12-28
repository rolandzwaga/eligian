---
code: css-invalid-value
---

**Cause:** a stylesheet of the program gives a property a value it does not take (a typo in a unit or a keyword, a missing unit, a color with the wrong number of digits), so browsers skip the whole declaration. **Fix:** correct the value; the message shows what the property takes when that is short. A length other than 0 needs a unit: `width: 10px`. When the value is right but very new, put the rule in `@supports (property: value) { … }`: what is in there is not checked, and older browsers get the rule before it.

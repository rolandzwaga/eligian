---
code: css-unknown-property
---

**Cause:** a stylesheet of the program sets a property that CSS does not have, so browsers skip the line without a word. It is nearly always a typo. **Fix:** write the property the message suggests (the `quickFix` replaces only its name). For a value of your own, use a custom property: `--speed: 2`. When the property is right but very new, put the rule in `@supports (property: value) { … }`: what is in there is not checked, and older browsers get the rule before it.

---
code: css-unknown-property
---

**Cause:** a stylesheet, or the object of `setStyle`, `animate` or `tween`, has a property that CSS does not know, so browsers skip it without a word. It is nearly always a typo. **Fix:** write the property the message suggests (the `quickFix` replaces only its name). For a value of your own, use a custom property: `--speed: 2`. When the property is right but very new: in a stylesheet, put the rule in `@supports (property: value) { … }`, which is not checked; in a program, write `// eligian-ignore css-unknown-property` above it.

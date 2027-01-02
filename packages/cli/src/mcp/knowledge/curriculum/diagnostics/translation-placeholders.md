---
code: translation-placeholders
---

**Cause:** the translations of a key do not have the same placeholders, such as `{{position}} of {{duration}}` in one language and `{{position}}` in another, so a value is missing there. Or a key for a `PositionTextController` has none at all, or one that it does not fill in: then the text never changes. **Fix:** write the same placeholders in every language. The message has the ones that the controller knows.

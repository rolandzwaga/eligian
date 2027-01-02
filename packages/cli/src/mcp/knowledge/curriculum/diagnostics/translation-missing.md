---
code: translation-missing
---

**Cause:** a translation key that the program uses has no text in one of its languages, so a visitor with that language sees nothing there: no other language takes its place. Or the whole locales file has nothing in a language of the `languages` block. **Fix:** add the text in the locales file, under that language with the same key. Remove a language from `languages` that the presentation does not have.

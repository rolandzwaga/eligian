---
code: unknown-language
---

**Cause:** the program asks for a language that its `languages` block does not have: `broadcastEvent(["<code>"], "language-change")`, also through the parameter of an action. The engine ignores it. Codes are matched exactly: `"nl"` is not `"nl-NL"`. It is a warning when the program has an `on event "language-change"` of its own. **Fix:** use a code of the block, or add the language, with its translations.

```eligian
languages { * "en-US" "English"  "nl-NL" "Nederlands" }
```

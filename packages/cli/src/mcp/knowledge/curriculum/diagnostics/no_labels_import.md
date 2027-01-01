---
code: no_labels_import
---

**Cause:** a translation key is used (the label argument of `addController("LabelController", "<id>")`, or an operation parameter of type label id) but the program has no `locales "./file.json"` import. **Fix:** add `locales "./locales.json"` and a `languages { … }` block, and put the key in the file under every language: `{ "en-US": { "hub": { "title": "Tour" } } }` gives the key `hub.title`.

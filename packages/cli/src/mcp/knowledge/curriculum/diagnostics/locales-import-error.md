---
code: locales-import-error
---

**Cause:** the `locales "./file.json"` import cannot be used: the file is unreadable, it is not valid JSON, or its shape is wrong. The message names the property (for example `Property "/en-US/greeting" must be a string`): every top-level key is a language tag from the `languages { … }` block, and every value under it is a map of label ids to strings. **Fix:** make the JSON valid, or give every label a string value under each language. While it fails, the label ids of the program are not checked. A missing file is `missing_labels_file`.

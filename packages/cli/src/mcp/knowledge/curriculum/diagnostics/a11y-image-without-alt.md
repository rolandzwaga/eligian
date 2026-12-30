---
code: a11y-image-without-alt
---

**Cause:** an `<img>` in the layout or an HTML import has no `alt`, so a screen reader reads its file name. **Fix:** write what the image tells at this place, in the words you would use on the phone: `alt="The hare, asleep under the tree"`, not `alt="image"` or the file name. When it adds nothing to the text next to it, say so with `alt=""`. When its text depends on the language, set it from the program with a `LabelController` on the attribute `alt`.

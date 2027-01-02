---
code: storage-key-not-saved
---

**Cause:** `loadFromStorage` asks for a key that the program never saves, while it saves one that looks like it and never loads that one. It is a warning, because another page can have saved the key. **Fix:** use the same key in both. A constant keeps them the same:

```eligian
const SCORE = "score"
```

`saveToStorage(@SCORE, …)` and `loadFromStorage(@SCORE, …)`.

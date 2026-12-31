---
code: message-as-html
---

**Cause:** an error: a text from a message ends up in an operation that reads HTML, such as `setElementContent`, directly or through a `+`, a constant or an action (the message names them). The text comes from another window, and a script in it would run here. **Fix:** put it in the page with `setElementText`, and the markup around it in the layout.

```
on message vote action show(answer) [
  selectElement("#answer")
  setElementText(answer)
]
```

See `map-messages`.

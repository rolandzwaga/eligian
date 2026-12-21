---
code: event-label-open-end
---

**Cause:** a time refers to `<label>.end` of an open range (`at 5s.. as keep [ … ]`). An open range runs until the timeline is left: it has no end. **Fix:** refer to `<label>.start`, give the event an end (`at 5s..9s as keep`), or label the closed event whose end you mean.

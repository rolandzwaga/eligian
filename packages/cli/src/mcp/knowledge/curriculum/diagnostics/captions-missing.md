---
code: captions-missing
---

**Cause:** the program adds a `CaptionsToggleController`, and none of its timelines has captions. The button is there, and does nothing. **Fix:** give the video or audio timeline its captions, or take the button away.

```eligian fragment
captions { "en-US" "./media/film.en.vtt" }
```

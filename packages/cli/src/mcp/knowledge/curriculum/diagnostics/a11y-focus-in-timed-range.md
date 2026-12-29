---
code: a11y-focus-in-timed-range
---

**Cause:** `setFocus()` is in a timed event. It runs when the timeline plays there, and also when somebody seeks to it, so it takes the focus away from the slider or button they are using. **Fix:** move the focus where a person asks for something: in `on enter`, on the heading of the view that opens (`tabindex="-1"`), or in the action that a click runs. For something new that appears while it plays, use `announceToScreenReader`, which leaves the focus where it is.

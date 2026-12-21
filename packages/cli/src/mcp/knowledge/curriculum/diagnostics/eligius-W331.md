---
code: eligius-W331
---

**Cause:** Eligius' lint of the compiled configuration: `navigateToRoute` runs in a list the engine starts on its own (a timeline action, an init action, or an event action on an event that every seek or deep link fires), so it navigates again on every seek or deep link into it. **Fix:** navigate from user input instead: an `on click` or `on key` interaction, whose action runs from a DOMEventListenerController or KeyboardController.

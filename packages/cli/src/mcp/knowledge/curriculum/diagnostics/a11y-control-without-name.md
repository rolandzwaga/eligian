---
code: a11y-control-without-name
---

**Cause:** a button, link or field has no text, label or `aria-label`, and nothing in the program gives it one, so a screen reader only says "button". **Fix:** give a button or link a text, or an `aria-label` that says what it does when it only has an icon: `<button type="button" id="play" aria-label="Play or pause">`. Give a field a `<label for="id">` or an `aria-label`. A `ScrubberController` does not name its slider; a `PlayToggleController` names its button only when it gets translation keys.

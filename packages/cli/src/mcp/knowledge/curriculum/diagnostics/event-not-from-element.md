---
code: event-not-from-element
---

**Cause:** the element never gets the event: `change` or `input` on something without a form field, `submit` on a button, `ended` or `play` on something that is no `<video>` or `<audio>`, `load` on a `<div>`. Events of fields and forms come up to the elements around them; those of media do not. **Fix:** name the element that the event comes from: the field, or the `<form>` for `submit`. For the end of a video timeline use an event action on `timeline-complete`.

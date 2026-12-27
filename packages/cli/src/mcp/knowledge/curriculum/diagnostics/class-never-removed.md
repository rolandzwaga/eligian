---
code: class-never-removed
---

**Cause:** a review warning: nothing in the timeline undoes this `addClass`, so the class stays on the element after the event ends, and when the timeline is seeked, left or entered again. **Fix:** remove it in the end block of the same event: `at 0s..3s target "#x" [ addClass("on") ] [ removeClass("on") ]`. When it must stay visible, make the range open instead of leaving the end block out: `at 0s.. target "#x" [ addClass("on") ] [ removeClass("on") ]` lasts until the timeline is left. A class added in `on enter` is removed in `on leave`. Do not remove it in a later event: `state-not-restored` then follows.

---
code: endable-action-not-ended
---

**Cause:** a warning: an endable action is called in the `if` of a timeline event (`at 0s..2s if (…) { hi("#a") }`), or in a loop event that `break` or `continue` can cut short. At the end of the range it is not known whether the call ran, so nothing ends it and what it did stays. **Fix:** write the event with two blocks and call the action in both; the call in the second block runs its end part: `at 0s..2s [ if (@@on) { hi("#a") } ] [ hi("#a") ]`. Called by the event itself (`at 0s..2s hi("#a")`) or in a plain `for`, an endable action ends by itself.

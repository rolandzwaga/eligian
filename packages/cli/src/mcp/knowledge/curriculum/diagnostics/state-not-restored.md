---
code: state-not-restored
---

**Cause:** a review warning: a block changes a class, text, style or attribute, and the block that belongs to it does not change it back; at most another event does. A seek skips the events in between, so it shows something else than playing does (`position-nondeterministic` in smoke). **Fix:** make the range as long as the state must be seen and put the inverse in its own end block: `at 5s..9s [ add ] [ remove ]`, or `at 5s.. [ add ] [ remove ]` for a state that stays until the timeline is left. For a text: the end block sets the earlier text again. What `on enter` sets for the whole view, only `on leave` undoes.

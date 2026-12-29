---
code: a11y-motion-without-reduced
---

**Cause:** a transition or animation of the program's CSS moves, grows or turns something, and no stylesheet has a rule for visitors who asked their system for less motion; it makes some of them ill. **Fix:** after the rules that move, add `@media (prefers-reduced-motion: reduce) { .beat { transform: none; } }`: take the movement away and keep the fade. An animation gets `animation: none` and must look finished without it. One finding stands for the whole program, so go through every rule with a `transform` or an animation.

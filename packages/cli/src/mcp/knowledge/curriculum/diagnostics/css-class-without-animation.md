---
code: css-class-without-animation
---

**Cause:** `animateWithClass` adds a class and waits until its CSS animation is done, and no rule with that class has an `animation`. So it goes on at once. A transition does not count. **Fix:** give the class an animation, or use `addClass` when it only has a transition or a new look.

```css
.pop { animation: pop 400ms; }
@keyframes pop { from { scale: 0; } }
```

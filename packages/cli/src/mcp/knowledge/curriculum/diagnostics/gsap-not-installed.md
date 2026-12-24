---
code: gsap-not-installed
---

**Cause:** a review warning: the program uses `tween`, `runChoreography` or `loadGsap`, and no `node_modules/gsap` is found from the program's directory upward. GSAP is not part of Eligius or Eligian, so the presentation's own project must provide it; without it the presentation plays without these animations. **Fix:** run `npm install gsap` in the presentation's project (next to its `package.json`), then check again. When the animation can be a one-time ease, a class with a CSS `transition` needs no package. The licence is explained in `map-gsap-animations`.

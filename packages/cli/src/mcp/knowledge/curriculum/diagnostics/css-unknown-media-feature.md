---
code: css-unknown-media-feature
---

**Cause:** a media query of a stylesheet asks for something that does not exist (`@media (max-widht: 800px)`), so it is never true and its rules never apply. **Fix:** write the name the message suggests, such as `max-width`. A value goes after a colon (`(max-width: 800px)`) or a comparison (`(width <= 800px)`).

---
code: a11y-color-contrast
---

**Cause:** a text stands out too little from what is behind it. The message has both colours as they are on the page, with every `opacity` around the text counted in, and the ratio that is needed: 4.5, or 3 for text from 24px, or 18.66px in bold. **Fix:** make the text or its background lighter or darker in the CSS. For something that is dimmed until its turn, use a colour of its own and not `opacity`, which makes the text and its background alike.

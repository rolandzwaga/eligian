---
code: html-attribute
---

**Cause:** the layout or the text of `setElementContent` has an attribute that browsers and screen readers do not know: a mistyped name (`tilte`, `aria-hiden`, `className`), a value that an ARIA attribute does not take (`aria-hidden="yes"`), a role that does not exist, or `disabled="false"`, which disables. **Fix:** write what the message suggests. A boolean attribute is on as soon as it is there: leave it out to turn it off. An attribute of your own starts with `data-`.

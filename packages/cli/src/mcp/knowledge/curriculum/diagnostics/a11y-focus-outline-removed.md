---
code: a11y-focus-outline-removed
---

**Cause:** a `:focus` or `:focus-visible` rule takes the outline of a control away and nothing comes in its place, so who uses the keyboard cannot see where they are. **Fix:** delete the declaration (the `quickFix`), or give the focus a style of its own: `:focus-visible { outline: 3px solid #1d4ed8; outline-offset: 2px; }`, in a colour that stands out from the background. To hide it for mouse clicks only, use `:focus:not(:focus-visible) { outline: none; }`.

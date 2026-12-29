---
code: a11y-control-not-reached
---

**Cause:** a control is on the page at this position, and the Tab key does not reach it: it has `tabindex="-1"`, or a script moves the focus on before it. **Fix:** take the `tabindex` away; a `<button>`, a link and a field are in the order by themselves. In a group where the arrow keys choose (a toolbar, tabs), give the group its `role`: then one tab stop is right.

---
operation: setFocus
card: "Moves keyboard focus to the first selected element: setFocus(), needs selectedElement; setFocus(true) does not scroll to it. A seek does not move the focus. Fits the heading of a view that opens, or the control a click opened. The element must be focusable (a button, link, form control, or an element with a tabindex attribute)."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "main" in "#stage" using raf {
  on enter [
    selectElement("#next")
    setFocus()
  ]
  at 0s..4s [
    selectElement("#box")
    addClass("visible")
  ] [
    selectElement("#box")
    removeClass("visible")
  ]
}
```

## Idioms

- In `on enter`, when a view opens: focus its heading (`<h2 id="title" tabindex="-1">`), so a
  screen reader reads on from there, or the control the view is about.
- In an action that a click or a key runs: focus what it opened.
- `getFocusedElement` reads the focus back; `announceToScreenReader` speaks a change without
  moving focus.

## Pitfalls

- A seek that starts or ends its event leaves the focus where it is, so a viewer who drags a
  slider keeps it. Playing to the event does move the focus, away from what the viewer was using:
  for most beats `announceToScreenReader` is the better choice.
- It needs `selectedElement`; an empty selection (a selector that matched nothing) throws at
  runtime.
- Only the first matched element is focused.
- An element that is hidden (`visibility: hidden`, `display: none`) does not take the focus: show
  the view first, and do not make a beat of its heading.
- Focus on a plain `div` without `tabindex` does nothing.
- Moving focus takes the keyboard away from what the viewer was using: a `keydown` listener on
  another element stops firing, since it fires only while its element has focus.

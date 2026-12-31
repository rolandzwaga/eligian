---
operation: setElementText
card: "Puts plain text in the selected element(s): setElementText(text). Markup in it shows as text and never runs, so use it for the text of a visitor or of another presentation. It replaces everything in the element."
---

## Example

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

action caption(selector: string, value: string) [
  selectElement(selector)
  setElementText("Now: " + value)
]

timeline "main" in "#stage" using raf {
  at 0s..2s target "#title" [
    setElementText("3 < 4, and <b>this</b> is not bold")
  ] [
    setElementText("")
  ]
  at 2s..4s caption("#title", "Done")
}
```

## Idioms

- Text that somebody typed, or that came with a message (`map-messages`): always this one.
- Text that changes while it plays: this one, unless it holds markup; then `setElementContent`.

## Pitfalls

- It needs `selectedElement`.
- It replaces the children: controllers attached inside them are detached.
- For a text that is translated, use a `LabelController`.

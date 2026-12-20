---
controller: PinnedLabelController
status: do-not-use
card: "Do not use yet: it pins a DOM label to a point that a CanvasController's renderer projects, and CanvasController needs a host renderer that an Eligian host module cannot declare yet. For text on screen use LabelController or setElementContent."
---

## Instead

- Translated text in an element: `LabelController` with a translation key.
- Positioned text: place the element with CSS in the layout, show it with a class.

## Call

The call compiles. Its arguments, in order: `target` (the `target` name of the CanvasController
whose renderer projects the anchor, required), `anchor` (a point `[x, y, z]` or the name of an
anchor the renderer knows, such as `"ISS"`, required) and `translationKey` (a key of the locales
file, optional):

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Pinned" in "#stage" using raf {
  on enter [
    selectElement("#box")
    addController("PinnedLabelController", "globe", [0, 0, 0])
  ]
  on leave [
    with "#box" { removeControllerFromElement("PinnedLabelController") }
  ]
}
```

## Pitfalls

- Without a CanvasController registered under the `target` name nothing projects the anchor and
  the label stays hidden.
- The label must be inside the CanvasController's element, with no other positioned element in
  between; offsets go in CSS margins.

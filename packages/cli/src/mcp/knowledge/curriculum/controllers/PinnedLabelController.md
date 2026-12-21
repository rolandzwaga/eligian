---
controller: PinnedLabelController
status: constrained
card: "Pins a DOM label to a point that a CanvasController's renderer projects. Constrained: needs a declared renderer (renderer Name in the extensions import) that implements project(anchor, out), and a CanvasController with the same target; the label is a descendant of the canvas element. Attach both in init."
---

## Call

The arguments, in order: `target` (the `target` name of the CanvasController whose renderer
projects the anchor, required), `anchor` (a point `[x, y, z]` or the name of an anchor the
renderer knows, such as `"ISS"`, required) and `translationKey` (a key of the locales file,
optional):

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"
extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#panel")
  addController("CanvasController", "Globe", "globe", { speed: 2 })
  selectElement("#box")
  addController("PinnedLabelController", "globe", [0, 0, 0])
]

timeline "Canvas" in "#stage" using raf {
  at 0s..4s [
    animateParameter("globe", "spin", 0, 1)
  ]
}
```

## Requires

- A `CanvasController` with that `target` in the program: the editor completes the declared
  targets and warns on another name (`unknown-parameter-target`).
- The label (`#box`) inside the canvas element (`#panel`), with no positioned element in
  between; offsets go in CSS margins.
- `project(anchor, out)` on the renderer: it writes `x`, `y` and `visible` into `out`.

## Pitfalls

- A point the renderer reports not visible (`visible: false`, behind the camera, occluded or
  clipped) hides the label, and so does an anchor it cannot resolve.

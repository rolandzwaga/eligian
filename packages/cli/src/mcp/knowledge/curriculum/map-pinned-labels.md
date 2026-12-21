---
id: map-pinned-labels
title: "Pinned labels: PinnedLabelController and anchors"
kind: mapping
use_cases:
  - "pinned label anchor"
  - "pin a label to a 3D point"
  - "label follows the canvas"
see:
  - "map-canvas-rendering"
  - "map-locales-and-languages"
card: "addController(\"PinnedLabelController\", target, anchor) in init keeps a label on a point or named anchor the renderer projects."
---

## The call

A pinned label is an ordinary DOM element (text, an icon, a translated caption) that a
`PinnedLabelController` keeps on a point of the scene a `CanvasController` draws. It attaches to
the selected element, like every controller (`map-controllers`), with three positional
arguments:

```
selectElement("<label selector>")
addController("PinnedLabelController", <target>, <anchor>, <translationKey>?)
```

- `target` (required): the `target` name of the `CanvasController` whose renderer projects the
  anchor. The editor completes the targets the program's CanvasControllers declare, and a name
  no CanvasController declares is a warning (`unknown-parameter-target`): a host may register
  the target itself. A LottieController target does not count, since it cannot project.
- `anchor` (required): a point or a named anchor (below).
- `translationKey` (optional): a key of the program's `locales` file (below).

Attach the label in `init`, after the `CanvasController` it names (`map-canvas-rendering`
explains why the canvas belongs in `init`); both then live for the whole presentation.

## Point and named anchors

The renderer decides what an anchor means, in its `project(anchor, out)` method: it writes the
anchor's position in CSS pixels from the canvas' top-left corner into `out.x` and `out.y`, sets
`out.visible`, and returns `true`.

- A **point anchor** is an array of numbers, usually `[x, y, z]`, passed to `project`
  unchanged: a fixed spot in the renderer's world.
- A **named anchor** is a string such as `"ISS"`, which the renderer resolves itself (an object
  of its scene). A named anchor may move: the label follows it in the same frame as the render
  that drew it.

`check` accepts a non-empty array of numbers or a non-empty string, and reports anything else as
the error `invalid-pinned-label-anchor` (an empty array, a boolean, an object, an element that
is not a number). Array elements may be constants that hold numbers, action parameters or
`@@` system properties; a constant that holds a string is the same error at that element.
Whether a name is known is the renderer's business, so `check` cannot see it.

## Hidden labels

The label is hidden (`visibility: hidden`) until a projection places it, and again whenever it
cannot be placed:

- `project` returns false: the renderer does not know the anchor (an unknown name, a point it
  cannot use). Eligius reports this once per attachment at runtime ("cannot project anchor
  'ISS'"), through the eventbus's `reportError` or `console.warn`. It keeps trying on later
  frames, so a model that finishes loading later shows its label without a new attach.
- `out.visible` is false: behind the camera, occluded or outside the canvas, as the renderer
  sees fit.
- The target is missing (no CanvasController with that `target` attached yet, or detached), or
  `project` throws (reported once as well).

So a label that never appears is usually a named anchor the renderer does not resolve, or a
target name that does not match the CanvasController's.

## The placement rule

The label must be a **descendant** of the CanvasController's element, with no other positioned
element in between: the label's origin and the canvas then share that element's padding box.
A label outside it is warned about once at runtime, and its position will be offset.

While attached, the label is `position: absolute` at `left: 0; top: 0` and is moved with a
`transform` only, which **centres** it on the projected point. The controller owns that
`transform`: put offsets in CSS `margin` instead (for example `margin-top: -2em` to sit above
the point). Detaching restores the element's inline `position`, `left`, `top`, `transform` and
`visibility`.

In the layout, that means the label sits inside the canvas element:

```
<div id="panel">          <!-- CanvasController: the canvas is drawn here -->
  <div id="box"></div>    <!-- PinnedLabelController: a descendant -->
</div>
```

## Text and translation

Without `translationKey` the element's content is left alone: write the label's text in the
layout. With it, the text comes from the program's `locales` file, is rendered again after a
language change and is sanitised, as `LabelController` does it (no extra registration). The
key is checked like every label id: a key the locales file does not hold is `unknown_label_id`,
and a key with no `locales` import at all is `no_labels_import` (`map-locales-and-languages`).

## Probe: a point and a named anchor

The canvas is on `#panel`; `#box` (inside it) follows the world origin `[0, 0, 0]`, and a
second label follows the renderer's `"ISS"` anchor. The shared probe layout has only one element
inside `#panel`, so the second label uses `#title` to show the call; in a real layout it is
another element inside the canvas element, or the placement rule above is broken.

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
  selectElement("#title")
  addController("PinnedLabelController", "globe", "ISS")
]

timeline "Labels" in "#stage" using raf {
  at 0s..4s [
    animateParameter("globe", "spin", 0, 1)
  ]
}
```

Read the output: each `addController` is `getControllerInstance` with the controller's name,
then `addControllerToElement` with `target` and `anchor` (and `translationKey` when given) in
its operation data. Nothing in the configuration checks the anchor against the renderer.

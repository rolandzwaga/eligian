---
controller: CanvasController
status: constrained
card: "Draws a host renderer class on a canvas in the selected element. Constrained: needs renderer Name in the program's extensions import and export const renderers = { Name } in the host module; attach it in init (once per engine, engine.init() waits for the renderer's setup); the element needs a CSS width and height. animateParameter and setParameter drive the renderer through the target name."
---

## Call

The arguments, in order: `renderer` (a renderer the `extensions` import declares, required),
`target` (the parameter target name for `setParameter`, `animateParameter` and
`PinnedLabelController`), `rendererOptions` (an object), `maxPixelRatio` (default 2) and
`renderWhenHidden` (default false):

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"
extensions "./host.ts" {
  renderer Globe
}

init [
  selectElement("#panel")
  addController("CanvasController", "Globe", "globe", { speed: 2 })
]

timeline "Canvas" in "#stage" using raf {
  at 0s..4s [
    animateParameter("globe", "spin", 0, 1)
  ]
}
```

## Requires

- `renderer Globe` in the `extensions` block, and `export const renderers = { Globe }` in the
  module: a class with `setup`, `render` and `dispose` (see `host-modules-contract`). An
  undeclared name is `unknown-renderer`; the name must be a string literal.
- The attach in `init`: it runs once per engine, and `engine.init()` waits for the renderer's
  `setup` before the first timeline starts. In a timeline event it is warned
  (`canvas-controller-in-timeline`). `destroy()` detaches it.
- A CSS width and height on the element: the canvas takes the element's size.

## Pitfalls

- A browser keeps about 16 live WebGL contexts; every attach creates one.
- `rendererOptions` reaches the renderer's `setup` as `context.options`.
- `animateParameter` and `setParameter` reach the renderer's `setParameter(name, value)`; with
  `parameterNames` on the renderer, other names are rejected.

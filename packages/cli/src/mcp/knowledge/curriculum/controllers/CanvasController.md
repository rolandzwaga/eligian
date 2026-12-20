---
controller: CanvasController
status: do-not-use
card: "Do not use yet: it draws a host renderer class on a canvas, and an Eligian host module cannot declare renderers yet, so every attach fails at runtime with 'could not retrieve renderer'. For animation use CSS classes with transitions, animate, or a LottieController."
---

## Instead

- Motion and fades: a class with a CSS `transition`, `addClass` / `removeClass` in the start and
  end blocks of an event; see `map-erased-parameters` and `presentation-patterns`.
- A designed animation: `LottieController` (status `constrained`).

## Call

The call compiles. Its arguments, in order: `renderer` (the name of a class the host registers
under `renderers`, required), `target` (a parameter target name for `setParameter`,
`animateParameter` and `PinnedLabelController`), `rendererOptions` (an object), `maxPixelRatio`
(default 2) and `renderWhenHidden` (default false):

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Canvas" in "#stage" using raf {
  on enter [
    selectElement("#panel")
    addController("CanvasController", "Globe", "globe", { speed: 2 })
  ]
  on leave [
    with "#panel" { removeControllerFromElement("CanvasController") }
  ]
}
```

## Pitfalls

- Nothing registers a renderer named `Globe` here: the `extensions` block declares operations,
  controllers and functions only, so the attach fails with "could not retrieve renderer".
- In Eligius a canvas belongs in an init action (the engine waits for the renderer's `setup`, and
  a browser keeps only about 16 WebGL contexts); a timeline block creates a new canvas and context
  on every pass.
- The element needs its size from CSS: a canvas in an element without a width and a height draws
  nothing.

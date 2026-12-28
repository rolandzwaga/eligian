---
id: map-canvas-rendering
title: "Canvas rendering: a host renderer on a CanvasController"
kind: mapping
use_cases:
  - "canvas renderer"
  - "draw a 2D or 3D scene on a canvas"
  - "WebGL or three.js scene"
  - "CanvasController"
see:
  - "host-modules-contract"
  - "map-pinned-labels"
  - "map-frame-parameters"
  - "map-shaders"
  - "map-program-and-config"
card: "A canvas drawn by host code: renderer Globe in extensions, addController(\"CanvasController\", \"Globe\", target) in init."
---

## Declare and export a renderer

A drawn or 3D scene is a *renderer*: a class in the host module that draws on a canvas the
built-in `CanvasController` creates and owns (size, pixel ratio, resizes, off-screen frames,
context loss, the frame clock, teardown). The program only names it. Declare it with
`renderer Globe` in the `extensions` block (a renderer takes no parameters), and export it from
the module under `renderers`:

```js
export const renderers = { Globe };
```

The members, in short (the full list, with `parameterNames`, `resize`, `project` and the
context-loss hooks, is in `host-modules-contract`):

- `setup(context)`, `render(frame)` and `dispose()` are required and must be **class methods**;
  an arrow-function field is reported as a missing method when the module is registered.
- `setup` may return a Promise; it is awaited. `render` is synchronous and must not keep the
  frame object. `dispose` runs once for every `setup`.
- `contextType` picks the context the controller creates: `'webgl2'` (the default), `'webgl'`,
  `'2d'`, or `'none'` for a library such as three.js that makes its own on `context.canvas`.

An undeclared name in a `CanvasController` call is `unknown-renderer`; the renderer argument
must be a string literal (`renderer-not-literal`).

## Attach it in init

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

The arguments, in order:

```
addController("CanvasController", renderer, target?, rendererOptions?, maxPixelRatio?, renderWhenHidden?)
```

- `renderer`: the declared renderer name (required).
- `target`: the name that `setParameter`, `animateParameter` (`map-frame-parameters`) and
  `PinnedLabelController` (`map-pinned-labels`) address; unique per engine.
- `rendererOptions`: an object handed to `setup` as `context.options`. `template:` placeholders
  in it are resolved first (that is how a shader import arrives, `map-shaders`); the values are
  **not** sanitised, so the renderer gets exactly what the program wrote.
- `maxPixelRatio` (default 2) caps the device pixel ratio of the backing store.
- `renderWhenHidden` (default false) keeps drawing while the canvas is off screen.

Attach every canvas in the program's `init [ … ]` block (`map-program-and-config`), not in a
timeline event:

- `engine.init()` waits for the renderer's `setup`, so shader compilation and texture loading
  happen before the first timeline starts, never inside a tick.
- A timeline action runs again on every loop wrap and backward seek, so a canvas attached there
  is created again each time, and a browser keeps only about 16 live WebGL contexts.

`check` warns about an `addController("CanvasController", …)` in a timeline event (`at`,
`sequence`, `stagger`, also inside `for` / `if` / `with`) as `canvas-controller-in-timeline`;
the editor's quick fix *Move to init* moves the `selectElement` and the `addController` into
`init`. Destroying the engine detaches the controller, so no `removeControllerFromElement` is
needed.

## The element needs a CSS size

The controller prepends a `<canvas class="eligius-canvas">` to the selected element, absolutely
positioned to fill it (a `static` element gets an inline `position: relative` while attached).
The canvas takes its size from the element, never the other way round: give the element a
width and a height in CSS (or a flex or grid layout that sizes it). A canvas whose element has
no CSS size draws nothing.

## Where it runs

- **Bundle and `eligian dev`**: the bundler imports the host module and registers the declared
  renderers; this is where you look at what is drawn.
- **The VS Code preview**: in a trusted workspace the module is bundled and the real renderer
  runs. In an untrusted workspace every declared renderer is a stand-in that draws nothing
  (its `contextType` is `'none'`, so no drawing context is created), and the presentation still
  plays.
- **`eligian smoke`**: the jsdom window gets fake 2D and WebGL contexts that draw nothing and
  write nothing; three.js runs on them too. The renderer's `setup`, parameter writes and
  projection run, so a throwing `setup`, an unknown parameter or a missing export
  (`smoke-host-export-missing`) is found. A canvas has no size
  there: `render` is not called and every pinned label stays hidden, so an error in `render`, what
  the canvas looks like and where a label is are not checked. Look at the result with
  `eligian_look` or in `eligian dev`.

See `host-modules-contract` for the renderer members, `map-frame-parameters` for driving them
from a timeline, `map-pinned-labels` for HTML labels on projected points and `map-shaders` for
GLSL files in `rendererOptions`.

---
id: map-shaders
title: "Shader imports: GLSL files as renderer templates"
kind: mapping
use_cases:
  - "shader frag template"
  - "import a .frag, .vert or .glsl file"
  - "fragment shader in rendererOptions"
  - "vertex shader glsl"
see:
  - "map-canvas-rendering"
  - "map-imports-and-assets"
card: "A .frag, .vert or .glsl import is a shader; @x becomes \"template:shader/<path>\", allowed only in a CanvasController's rendererOptions."
---

## The shader asset type

A named import of a GLSL file is a **shader import**. The type comes from the extension, like
every other asset import (`map-imports-and-assets`):

| Import | Asset type |
| --- | --- |
| `import globeFrag from "./globe.frag"` | shader |
| `import globeVert from "./globe.vert"` | shader |
| `import noise from "../shared/noise.glsl"` | shader |
| `import tint from "./tint.fs" as shader` | shader (`as shader` classifies any other extension) |

The path is relative to the importing file, like every import. A shader file that cannot be read
is `shader-import-error` at the import.

A shader is GLSL source for a renderer, not markup. Importing one as HTML is an error,
`shader-file-as-html`: both `layout "./globe.frag"` and `import x from "./globe.frag" as html`
are reported.

## `@name` becomes a template name

A shader's text never goes into the configuration. `@globeFrag` compiles to the string
`"template:shader/<path>"`, where `<path>` is the import path, normalised with forward slashes,
relative to the importing program's directory; a leading `..` is kept:

- `import globeFrag from "./globe.frag"` → `"template:shader/globe.frag"`
- `import noise from "../shared/noise.glsl"` → `"template:shader/../shared/noise.glsl"`

Eligius resolves `template:` placeholders when the configuration is loaded, before the
renderer's `setup` runs, so the renderer reads the GLSL source from `context.options`. The
compiled program carries the templates beside the configuration, as a map from
`shader/<path>` to the file's text (one leading byte-order mark removed).

## Only in rendererOptions

Templates are **not sanitised**: Eligius inserts them as they are. A shader must only reach a
renderer, so `@name` of a shader import is allowed only inside the `rendererOptions` object, the
fourth argument of `addController("CanvasController", …)`, at any depth (nested objects and
arrays included):

```
addController("CanvasController", "Globe", "globe", {
  fragmentShader: @globeFrag,
  passes: [{ fragment: @noise }]
})
```

Anywhere else (another argument, an operation, a `const`, an expression) it is an error at the
reference, `shader-outside-renderer-options`. The renderer reads the source from
`context.options.fragmentShader` in its `setup` (`map-canvas-rendering`).

## Where the templates go

Every runtime registers the program's templates for you:

- `eligian compile --bundle` and `eligian dev` put them in the bundle and register them as the
  importer's `templates`;
- `eligian smoke` registers them with the engine it plays, so the placeholders resolve (its
  contexts are fake: no shader is compiled on a GPU; look in `eligian dev`);
- the VS Code preview registers them, trusted workspace or not, and recompiles when a shader
  file is saved.

A plain `eligian compile -o story.json` writes the templates next to the configuration, in
`story.templates.json`; your host registers that map as the importer's `templates`. The MCP tool
`eligian_compile` lists the template names in its summary and returns the map as `templates`
with `view: "full"`.

Write `@name`, not the literal. A literal `"template:…"` string that names no template of the
program is reported by `eligian check` as `eligius-E001` (Eligius lint), and fails at
`createEngine` at runtime.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"
extensions "./host.ts" {
  renderer Globe
}

import probeFrag from "./probe.frag"

init [
  selectElement("#panel")
  addController("CanvasController", "Globe", "globe", { fragmentShader: @probeFrag })
]

timeline "Shaders" in "#stage" using raf {
  at 0s..4s [
    animateParameter("globe", "spin", 0, 1)
  ]
}
```

Read the output: the `init` action's `rendererOptions` holds
`"fragmentShader": "template:shader/probe.frag"`; the GLSL text is not in the configuration.

## Rules

- Keep GLSL in `.frag`, `.vert` or `.glsl` files beside the program and import them; do not
  paste shader source into a string.
- Pass shaders only through `rendererOptions` of a `CanvasController` attached in `init`.
- With a plain `compile -o`, ship `<out>.templates.json` with the configuration and register it;
  prefer `--bundle`, which does that for you.
- A canvas 2D renderer has no use for a shader; import one only for a WebGL renderer.

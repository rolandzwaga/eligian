# Eligian Examples

This directory contains the Eligian Tour, the Canvas Globe, a feature demo with its libraries, and
library-import test cases.

## The Eligian Tour

**[eligian-tour/](eligian-tour/)** is a presentation about Eligian, written in Eligian: a hub and eight
chapters (Timeline & Time, Actions & Composition, Logic & Data, Timeline Power Tools, Files & Imports,
Engine Reach, The Editor, The Command Line). Each chapter is an annotated walkthrough: the code pane
reveals the snippet it explains, the effect pane runs it, and the chapter itself is written with the
constructs it teaches. The editor and CLI chapters reenact VS Code and a terminal in CSS-built mock UI,
with every string copied from the real tools.

- Watch it: https://rolandzwaga.github.io/eligian/ (built by `.github/workflows/pages.yml` with
  `eligian … --bundle`), or locally with `eligian dev examples/eligian-tour/tour.eligian --open`
  (from the repo root: `node packages/cli/bin/cli.js dev examples/eligian-tour/tour.eligian --open`).
- Keys: `1`–`8` open a chapter from the hub, `Esc` returns, `space` pauses, `r` replays.
- Files: `tour.eligian` (the hub and every chapter timeline), `presentation.eligian` (the walkthrough
  library), `layout.html`, `tour.css`, `locales.json`, `hint.html`, `host.js` (a host module);
  `storyboards/` holds one storyboard per chapter and `ELIGIUS_EXECUTION_MODEL.md` the runtime model the
  tour relies on.
- Like every example except the error cases under `libraries/`, it is checked in CI: `pnpm run check:examples`, `pnpm run smoke:examples` and
  `pnpm run fmt:examples`.

## Canvas Globe

**[canvas-globe/](canvas-globe/)** is a small canvas presentation: a 2D host renderer (`Globe`,
declared as `renderer Globe` in `extensions`) drawn on a canvas that the `init` block attaches to
`#stage` with the `CanvasController`. The timeline turns the globe with `animateParameter` on its
`rotation` parameter. Two labels are pinned to the globe with the `PinnedLabelController`: one at a
world point (`[0, 0, 1]`), one at the named anchor `"ISS"` that the renderer projects itself. The
shader import of `globe.frag` registers the file as a template, and `@globeFrag` in the renderer
options reaches the renderer's `setup` as the file's text.

- Watch it: `eligian dev examples/canvas-globe/main.eligian --open` (from the repo root:
  `node packages/cli/bin/cli.js dev examples/canvas-globe/main.eligian --open`).
- Files: `main.eligian` (the program), `host.ts` (the host module with the `Globe` renderer),
  `globe.frag` (the shader imported as a template), `layout.html`, `styles.css`.
- Like the tour, it is checked in CI: `pnpm run check:examples`, `pnpm run smoke:examples` and
  `pnpm run fmt:examples`.

## Files

### Main Demo
- **[demo.eligian](demo.eligian)** - feature inventory, not idiom: a presentation that exercises
  many language features, not a model of how to write one (sequences, interactions, `on enter` /
  `on leave`, event labels (`as intro`) and host modules are in the tour instead). It is excluded from the MCP example
  corpus and the evals, and it does not pass `check --selector-not-in-layout ids --max-warnings 0`
  (17 warnings, 13 of them `selector_not_in_layout`); it passes `check:examples` (which checks it
  with `--selector-not-in-layout off`), `smoke:examples` and `fmt:examples`. Features covered:
  - Asset imports (CSS, HTML, locales, libraries) and a `languages` block
  - Constants (all Eligius types: string, number, boolean, array, object)
  - Custom actions with JSDoc documentation
  - Type annotations and type inference
  - Control flow (if/else, for loops, break/continue)
  - Timeline events with operations
  - Library imports and action calls
  - Stagger animations
  - Private actions (in the imported libraries)
  - Event actions (`on event`), with topics

### Supporting Assets
- **[demo-styles.css](demo-styles.css)** - CSS styles for the demo
- **[demo-layout.html](demo-layout.html)** - HTML layout structure
- **[demo-labels.json](demo-labels.json)** - translations (en-US, nl-NL, fr-FR) for the demo's
  `locales` import

### Library Files
Located in `libraries/`:

- **[animations.eligian](libraries/animations.eligian)** - Reusable animation actions:
  - `fadeIn()`, `fadeOut()` - Opacity animations
  - `slideInLeft()`, `slideInRight()`, `slideOut()` - Transform animations
  - `scaleIn()`, `rotate()` - Scale and rotation effects
  - Private helper `resetTransforms()`

- **[utils.eligian](libraries/utils.eligian)** - Safe utility actions:
  - `safeAddClass()`, `safeRemoveClass()`, `safeToggleClass()` - Class manipulation helpers
  - `safeSetContent()` - Content setting helper
  - `batchAddClass()`, `batchRemoveClass()` - Batch operations on multiple elements
  - Private helper `debugLog()`

- **[nested/](libraries/nested/)** - Library import chains:
  - `chain-test.eligian` imports `a.eligian`, which imports `b.eligian`, which imports `c.eligian`
    (`chain-test.json` is a compiled output of it from November 2025, not regenerated since;
    `test-styles.css` its styles)
  - `cycle-test.eligian` imports `cycle-a.eligian` and `cycle-b.eligian`, which import each other:
    a circular-import error on purpose (left out of `check:examples` and `smoke:examples`)

- **[errors/](libraries/errors/)** - Library import errors on purpose (left out of every examples
  script):
  - `broken.eligian` - a syntactically broken library; `broken-import.eligian` imports it
  - `missing-import.eligian` - imports a library file that does not exist

## Running the Demo

1. Open `demo.eligian` in VS Code with the Eligian extension installed
2. Use the "Eligian: Preview Timeline" command (Ctrl+K V / Cmd+K V)
3. Watch the presentation play through all features

## Language Features Demonstrated

| Feature | Location in demo.eligian |
|---------|--------------------------|
| **Asset Imports** | Lines 28-33 |
| **Constants** | Lines 39-47 |
| **Type Annotations** | Action definitions (lines 58+) |
| **JSDoc Comments** | All actions (preceding definitions) |
| **If/Else** | `validateInput()`, `checkValue()` actions |
| **For Loops** | `showItems()`, `searchItems()` actions |
| **Break/Continue** | `searchItems()`, timeline line 244 |
| **Private Actions** | None in demo.eligian (`private` is only allowed in library files): `resetTransforms()` in `libraries/animations.eligian`, `debugLog()` in `libraries/utils.eligian` |
| **Library Imports** | Lines 32-33, used throughout timeline |
| **Timeline Events** | Lines 162-266 |
| **Stagger Animations** | Timeline line 201 |
| **Event Actions** | Lines 287-410 (topics at lines 328 and 339) |
| **Type Inference** | `logMessage()`, `HandleDOMMutation()` (params without explicit types) |

## Best Practices Shown

1. **Modular Design**: Reusable actions in separate library files
2. **Type Safety**: Parameters typed for compile-time validation (apart from the type-inference examples)
3. **Documentation**: JSDoc comments on all public actions
4. **Valid Operations**: All examples use only valid Eligius operations
5. **Encapsulation**: Private actions for internal helpers
6. **Naming Conventions**: Clear, descriptive names for all entities
7. **Code Organization**: Logical sections with comments

## Previous Examples (Removed)

The examples directory previously contained 35+ individual test files. These have been consolidated into the demo to reduce clutter.

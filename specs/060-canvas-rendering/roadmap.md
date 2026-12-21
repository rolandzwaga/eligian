# Roadmap: frame parameters, canvas renderers, pinned labels and shaders (spec 060)

Source: the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md` (Eligius 4.4.0, spec 008). Section numbers like "H4(a)" point into that hand-off.

## 1. Goal and non-goals

### Goal

Everything Eligius 4.4.0 adds is reachable, validated and runnable from an `.eligian` program, in every place a program runs: `eligian compile --bundle`, `eligian dev`, `eligian smoke`, the VS Code preview and the MCP tools.

- `setParameter` and `animateParameter` as ordinary operation calls.
- `CanvasController` (a host renderer on a canvas) and `PinnedLabelController` (DOM labels pinned to points the renderer projects).
- Host renderers declared in the `extensions` block: `renderer Globe`.
- Canvases attached once, at engine init, through a program-level `init [ ... ]` block.
- Shader files imported like other assets and delivered to the renderer as `template:` names.

### Non-goals

- No frame events in the DSL: frames are reachable only through `engine.onFrame` / `services.onFrame` (hand-off "Things to keep in mind").
- No WebGL, three.js or shader tooling in Eligian (no GLSL validation, no GLSL highlighting beyond what VS Code already has).
- No migration for the configuration key erasure (H7): the compiler cannot tell a leak from a deliberate omission. A CHANGELOG line only.

### Success criterion

A new example `examples/canvas-globe/` (a canvas 2D renderer, so it runs under jsdom's fake contexts) with one canvas in `init`, an `animateParameter` in a timeline action, a point-anchored and a name-anchored pinned label and one shader import, passes `check:examples`, `fmt:examples` and `smoke:examples` (with `--determinism`), and plays in the preview and in `eligian dev`.

## 2. Phase 0: dependency (done on `chore/eligius-4.4.0`)

- `eligius` 4.3.0 → 4.4.0 in the root `package.json` and `packages/cli/package.json`; lockfile updated.
- Metadata regenerated (`generate:metadata`, `generate:registry`; both outputs are gitignored and rebuilt by `pnpm build`): `setParameter`, `animateParameter`, `CanvasController`, `PinnedLabelController` and `LottieController.target` are in.
- Test doubles: the two `IEngineServices` doubles (`else-if.spec.ts`, `runtime-concatenation.spec.ts`) gained throwing `onFrame`, `requestFrame` and `getParameterRegistry`. The engine doubles (`dev-client.spec.ts`, `playhead.spec.ts`) are not typed as `IEngineServices` / `IEligiusEngine` and needed nothing.
- Counts in the registry and metadata specs (+2 operations, +2 controllers, `LabelController.translationKey` now `ParameterType:labelId`).
- MCP knowledge (`packages/cli`):
  - Overlays `operations/setParameter.md`, `operations/animateParameter.md`, `controllers/CanvasController.md`, `controllers/PinnedLabelController.md`. Both canvas controllers are `do-not-use` until phase 3; phase 3 flips them and rewrites their overlays.
  - `controllerCard` leaves out Eligius' description for a `do-not-use` controller (the canvas descriptions alone pushed the `controllers` chunk to 6450 words, cap 6000). When phase 3 flips the status, the description comes back: trim it (first paragraph) or raise the cap then.
  - `E320` in `ELIGIUS_LINT_RULES` with the overlay `diagnostics/eligius-E320.md`.
  - Runtime claim 22 was false on 4.4.0 ("addController hands the controller the block's operationData itself, not a copy"): every built-in controller now keeps a copy, and `addControllerToElement` erases its configured keys. The claim, its probe, `runtime-quirks.md` and the tour's `ELIGIUS_EXECUTION_MODEL.md` now state the 4.4.0 behaviour.
  - The AGENTS.md block went to 8221 bytes (cap 8192) with the two operation names; the docs-pointer sentence was tightened to 8186. **The block has 6 bytes left**: every new chunk in phases 1 to 5 needs room made first (for example one line per kind instead of one per hand-written chunk).
- CHANGELOG `Unreleased`: Eligius 4.4.0, the key erasure behaviour change (H7), exact pause.

## 3. Decisions

Decided by the user on 2026-12-20. Only D2 departs from the recommendation.

| # | Question | Decision | Rejected |
|---|---|---|---|
| D1 | Where do canvases get attached? | A program-level `init [ ... ]` block, compiled into one more init action after `init-globaldata` (H3a) | Only a timeline action from 0s (no grammar change; recreates the canvas and WebGL context on every loop and backward seek) |
| D2 | Does `init` take end operations (`init [ start ] [ end ]`)? | **Endable**, like `at` events: `init [ start ] [ end ]`, the end list optional; the end operations run when the engine is destroyed | One list only |
| D3 | The `template:` name of a shader import | The project-relative path with forward slashes, `shader/<path>` (unique in a bundle, survives library imports, readable in the JSON) | The import name (collides across documents) |
| D4 | Plain `eligian compile` (no `--bundle`) of a program with shader imports | Write a sidecar `<out>.templates.json` (`{name: source}`) next to the JSON and say so on stderr; `eligian_compile` returns it as `templates` | A warning that the host must register the templates itself |
| D5 | Who reports an undeclared renderer? | Validator H4(a) at the source; `E320` added to `LINT_RULES_CHECKED_BY_ELIGIAN` | Both (duplicate diagnostic) |
| D6 | `animateParameter` outside a timeline action's start operations | Error (it throws at runtime): in any `action` body (also one called from a timed event), an event action, `init`; `on enter`/`on leave` decided in the phase 1 spec (see phase 1, item 3) | Warning |
| D7 | `CanvasController` attached in a timeline event | Warning with a quick fix *Move to init* | Warning only; no check |

**D6 amendment (user ruling 2026-12-20, spec 060 phase 1 FR-012 / FR-028):** `animateParameter` in an end list of a timeline action (`at` end block, a sequence item's end block, `sequence … then [ … ]`, a stagger end block) and in `on leave` is a warning `animate-parameter-in-end` ("use `setParameter`"), not an error; in `on enter` it is a warning `animate-parameter-open-range`. Elsewhere outside a timeline action's start operations it stays an error (`animate-parameter-placement`).

## 4. Phases

Each phase runs through a phase workflow (`.claude/workflows/canvas-rendering-phase.js`, cloned from `mcp-server-phase.js`): specify, plan, build. Artifacts in `specs/060-canvas-rendering/phase-N-<slug>/`.

### Phase 1: operations and controllers in the DSL (no grammar change)

**Status: ✅ COMPLETE (2026-12-20)** — see specs/060-canvas-rendering/phase-1-operations-controllers/compliance.md

Everything here comes through the regenerated metadata; the work is checks, completions and the runtimes.

1. **Positional orders** (H2): tests that pin each call of the H2 table to its compiled `operationData` (`setParameter`, `animateParameter` with and without `easing`, `LottieController` with `target`, `CanvasController`, `PinnedLabelController`). These orders are DSL API from now on.
2. **Easing completions**: the 13 easings of `animateParameter` offered like other constant lists; an unknown easing an error with did-you-mean (check whether the existing constant-list validation covers it once the metadata is there).
3. **Validators**:
   - H4(c) `PinnedLabelController` `anchor`: a non-empty array literal of finite numbers, or a non-empty string literal.
   - H4(d) generalise `label-parameter-validator.ts` from `LabelController`'s first argument to every controller parameter typed `ParameterType:labelId`; keep the `addController("LabelController", "labels.unknwn")` test.
   - D6 `animateParameter` placement. Eligius checks `this.action` (`src/operation/animate-parameter.ts`, `isTimelineAction`), so it throws inside any Eligian `action`, **also one called from a timed event** (a call compiles to `requestAction` + `startAction`, which runs the callee as an action of its own), and inside event actions and init actions. Statically: an error in an action body (local or library) and an event action; fine directly in an `at` start block. Open point for the spec: `on enter` compiles to an open-ended timeline action from 0s, so it passes the runtime check; find out what the ramp does without an end and decide error or warning.
4. **`setParameter` / `animateParameter` targets**: completion of target names from the program's `CanvasController` / `LottieController` `target` literals; a warning for a target no controller in the program declares (a host may register one, so not an error).
5. **Runtimes**:
   - Smoke runner DOM: fake 2D / WebGL contexts, `ResizeObserver`, `IntersectionObserver`, `matchMedia` stubs (after Eligius' `canvas-factory.ts` and `observer-factory.ts`), so a `CanvasController` can attach under jsdom.
   - Smoke: "CanvasController: detached before renderer setup finished" during teardown is not a program error.
   - Exact pause (Breaking in 4.4.0): check `extension/media/playhead.ts` and `smoke/determinism.ts` for grid-position assumptions and for `timeline-pause` being the last event of a pause; media timelines report the duration once more before `end`.
6. **Docs and knowledge**: operation and controller docs in `eligian_docs` / `eligian_operations` (regenerated from metadata; check the curriculum mentions them), CHANGELOG `Unreleased` section.

Exit: `pnpm run ci`, `pnpm test`, the example gates and `effect:check` green; a fixture program using `setParameter`, `animateParameter` and a Lottie `target` compiles and smokes.

### Phase 2: the `init` block (D1, D2)

**Status: ✅ COMPLETE (2026-12-20)** — see specs/060-canvas-rendering/phase-2-init-block/compliance.md

1. **Grammar**: `InitBlock: 'init' '[' start operations ']' ('[' end operations ']')?` (D2) at program level, at most one per program (validator); `init` stays usable as an identifier (keyword-as-identifier lists, `RESERVED_KEYWORDS` ×2, `NAME_RULES`, parser regression test). Not allowed in `library` files.
2. **Transformer**: one init action named `init`, after `init-globaldata`, with the first list as start operations and the optional second list as end operations (run on engine destroy; check in Eligius which teardown order applies to controllers attached in the start list), compiled with the same rules as an action body (action calls, `with`, `for`, `if`, erased parameters). `origin: 'init'` for `explain`.
3. **IDE**: outline entry, formatter rule, completion of the keyword at program level, hover, the TextMate grammar.
4. **Map and errors**: `eligian-map.ts` already maps `initActions`; check that a runtime error in an init operation is located (preview, smoke, dev).
5. **D7**: the `CanvasController`-in-a-timeline warning and the *Move to init* quick fix (or in phase 3, once renderers exist).
6. **Reach**: LANGUAGE_SPEC section, the brief tree (an `init` question only if it changes what the agent asks; else none), `eligian_docs` chunk, the tour's *Files & Imports* chapter or the keyword list.

Exit: as phase 1, plus init-action tests in the compiler and smoke (an `init` block's `selectElement` + `addClass` is visible at position 0 and survives a loop).

### Phase 3: host renderers

**Status: ✅ COMPLETE (2026-12-21)** — see specs/060-canvas-rendering/phase-3-host-renderers/compliance.md

1. **Grammar** (H3): `HostRenderer: 'renderer' name=ActionName;` in `HostDeclaration`; `renderer` in the keyword-as-identifier lists and the reserved lists; parser regression test; `pnpm langium:generate`.
2. **Language** (H4): `hostRenderers(context)`, `HostModule.renderers`, `hostModuleOf`; validators H4(a) (renderer argument of `CanvasController` only, string literal, declared, did-you-mean; never `LottieController`), H4(b) (one namespace with operations, controllers, functions, the two new built-in names included), D7 if not done in phase 2; completion of declared renderer names at `CanvasController`'s first argument; hover.
3. **Lint** (H4): `customRenderers: host?.renderers ?? []` into `lintConfiguration`; `E320` into `LINT_RULES_CHECKED_BY_ELIGIAN` (D5).
4. **CLI** (H5): `dev/host-module.ts` (`HostRegistrations.renderers`, `registrationsOf`), `bundler/runtime-bundler.ts` (`renderers` map with every declared renderer in `createImporter`; `CanvasController` and `PinnedLabelController` from `eligius/runtime`), `smoke/smoke-runner.ts` (`renderers` in the registrations).
5. **Extension preview** (not in the hand-off): `media/host-registrations.ts` (`renderers` in `HostRegistrations` and `pick`), `PreviewPanel.ts` (passes `host.renderers`), `media/preview.ts` (the `EligiusResourceImporter`); untrusted workspaces get a stand-in renderer that draws nothing, like the stand-in controllers.
6. **MCP**: renderers in `mcp/tools/project.ts` and `mcp/brief/adopt.ts`; the brief tree's host-module question (branch H) asks about renderers; bump `TREE_VERSION`; `CanvasController` and `PinnedLabelController` overlays from `do-not-use` to `constrained` (needs a host renderer) with a probe that declares one; `host-modules-contract` gains the renderer contract.
7. **Breaking for hosts** (H10): a host controller named `CanvasController` or `PinnedLabelController` is now an error (validator H4(b) via the metadata).

Exit: as phase 1, plus a bundle, a `dev` build, a smoke run and a preview of a program with a declared 2D renderer.

### Phase 4: shaders as templates

**Status: ✅ COMPLETE (2026-12-21)** — see specs/060-canvas-rendering/phase-4-shaders/compliance.md

1. **Asset type** (H6): `shader` for `.frag`, `.vert`, `.glsl` (`asset-type-inference.ts`, grammar `AssetType`); `shader` keyword handled as in phase 3.
2. **Compile**: a reference to a shader import compiles to `'template:<name>'` (D3); a shader import used anywhere that reaches the DOM (layout, HTML content, an operation argument outside `rendererOptions`) is an error (H6.5). Decide in the spec whether "only inside `rendererOptions` of a `CanvasController`" is the rule or whether host operations may take one.
3. **Templates map**: bundler (`createImporter({templates})`), smoke runner and `eligian dev` (`EligiusResourceImporter`), preview (read through the asset loader, hot reload when the shader file changes), plain compile sidecar (D4), `eligian_compile`.
4. **Lint**: the template names as `lintConfiguration`'s `templates`, so a misspelt name is `E001` at the placeholder's source.
5. **IDE**: missing shader file as for other assets (`media-file-missing`-style diagnostic), Go to Definition on the import path, hover shows the first lines.

Exit: the success criterion of section 1.

### Phase 5: documentation and reach

**Status: ✅ COMPLETE (2026-12-21)** — see specs/060-canvas-rendering/phase-5-docs-reach/compliance.md

- LANGUAGE_SPEC 3.2.5 (H8): `renderer`, the `IRenderer` contract in short, the two controllers with their positional parameters and the label placement rule, `setParameter` / `animateParameter` and the easings, `LottieController.target`, shader imports, the `init` block.
- The example `examples/canvas-globe/` (section 1) and a canvas chapter or beat in the tour.
- `eligian_docs` chunks (canvas, pinned labels, frame parameters, shaders), the `new-presentation` prompt's host-module step, an `eligian init` template only if the brief interview should offer one.
- README feature list, CHANGELOG, extension snippets.
- The MCP eval: one case that needs a renderer and a pinned label (`evals/mcp/`).

## 5. Tests worth having

The hand-off's list, mapped to phases: parser keywords (P2, P3, P4), H4(a) / (b) / (c) / (d) validators (P1, P3), lint E320 and E001 (P3, P4), bundle maps and a smoke run with canvas and pinned label (P3, P4), key erasure with two `LottieController`s (P1), and a real-engine test after Eligius' `src/test/integration/canvas-rendering.spec.ts` (P4: setup sees the shader source, `animateParameter` reaches `setParameter`, a pinned label gets a transform).

## 6. Risks

- **jsdom stubs drift from Eligius' own fixtures.** Copy their shape, not their code (import bans), and keep one smoke test that fails if `CanvasController` cannot attach.
- **Keyword growth** (`init`, `renderer`, `shader`): every new keyword can break existing programs that use it as a name. The keyword-as-identifier rules and the regression tests in each phase cover it; run `check:examples` on the tour after each grammar change.
- **Preview trust model**: a renderer is host code. It runs only in trusted workspaces, like host controllers.
- **MCP knowledge budgets**: the AGENTS.md block (8192 bytes, 6 left) and the `controllers` chunk (6000 words) are both near their caps; see phase 0.

## 7. Eligius follow-ups

- **A released binding writes to an unregistered target** (found in phase 1, T024, 2026-12-20). **Fixed in Eligius 4.4.1** (released 2026-12-20; Eligian bumped the same day): such a binding is now dropped without writing or warning. The smoke frame wait (FR-032) stays: it also lets other next-frame work settle before `stop`. `animateParameter`'s binding is released when its action ends and written once more on the next frame (`src/util/parameter-registry.ts`, `_write` at about :394-400). When the target was unregistered in between (a `removeControllerFromElement` in `on leave`, which runs on `stop`), it warns "ParameterRegistry: no parameter target named '<t>' is registered yet; its animated parameters are applied once it is." For a released binding that is wrong: nothing will be applied later. Proposed fix in Eligius: drop a released binding without a warning when its target is gone (or drop the target's released bindings in `unregister`). Eligian works around it in smoke (phase 1 FR-032: one animation frame after every step); a browser shows the warning in the console when the user stops while a ramp to the end is still being written.

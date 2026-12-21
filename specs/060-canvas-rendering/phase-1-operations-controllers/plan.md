# Implementation Plan: canvas rendering, Phase 1: operations and controllers in the DSL (no grammar change)

**Branch**: `chore/eligius-4.4.0` | **Date**: 2026-12-20 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/060-canvas-rendering/phase-1-operations-controllers/spec.md` (reviewed, clarified 2026-12-20), roadmap §3 / §4 phase 1, the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md`.

Every claim about existing code below was checked on 2026-12-20 with typegraph (`ts_module_exports`, `ts_navigate_to`) or Grep / Read, and is cited as `file:line`. Eligius runtime behaviour is cited from the installed bundle `node_modules/.pnpm/eligius@4.4.0_…/node_modules/eligius/dist/engine-factory-021f1589.mjs` (shortened to `ef.mjs`) and its `.d.mts` files. Three runtime facts were **measured** with throw-away `tsx` probes against the installed engine (scripts in the session scratchpad, deleted after the run); their results are quoted verbatim in "Corrections".

## Summary

Phase 1 adds no grammar. It adds, on top of the regenerated 4.4.0 metadata:

1. **Language** (`@eligian/language`): a constant-list literal check inside `validateParameterTypes` (FR-005); a generic argument-value completion for constant lists (replacing the default list) and parameter targets (merged ahead of the default list) (FR-002, FR-004, FR-014, FR-003), located through the existing `findActiveCall` of signature help (C-10); a new `FrameParameterValidator` with the `PinnedLabelController` anchor check, the `animateParameter` placement check (default-deny) and the unknown-target warning (FR-007, FR-010–FR-016, FR-029); the label-ID check and the label-ID completion generalised to every `ParameterType:labelId` controller parameter (FR-009, FR-030); a cached declared-target set on the scope provider (FR-013, FR-017); five new diagnostic codes (FR-025).
2. **CLI smoke** (`eligian`): canvas context stand-ins and a foreign-`AbortSignal` shim on the shared jsdom window (FR-018, FR-019 and correction C-2), a test-only `registrations` seam (FR-019), and one teardown predicate on all four report routes (FR-020).
3. **Extension preview**: an immediate playhead report on `pause` and `timelineComplete` (FR-021).
4. **Knowledge**: five diagnostic overlays, updated `parameter_type`, `setParameter`, `animateParameter` overlays (FR-023–FR-025); the spec 058 D-L3 Lottie smoke limit corrected in `LottieController.md` and the CLI README, which FR-018 makes false (C-9, FR-031 by amendment A-3); CHANGELOG (FR-026); the D6 amendment note in the roadmap (FR-028).
5. **Tests** for FR-001 (positional orders), the exit fixture (FR-027) and every SC.
6. **Spec amendments A-1 (SC-009(a)), A-2 (SC-004 / FR-007), A-3 (new FR-031 / SC-019, FR-026 list: the D-L3 correction) and A-4 (FR-014 / SC-007: target items merged ahead of the default list)** applied to spec.md before tasks.md (gate section below).

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Langium (AST, `WorkspaceCache`, `AstUtils`), `eligius@4.4.0` (installed), jsdom (smoke), Vitest, Biome. No new dependency.
**Storage**: none.
**Testing**: Vitest per package; language helpers `createTestContext()`, `getErrors()`, `getWarnings()`, `setupDocuments()` (`packages/language/src/__tests__/test-helpers.ts:337`, `:496`, `:513`, `:650`).
**Target platform**: Windows and Linux (CI is Linux); the CLI (Node), the VS Code webview (browser).
**Performance goals**: none new; the declared-target walk costs one AST walk per workspace state per document (same order as `getCallableActions`).
**Constraints**: no stdout writes from smoke stand-ins (MCP stdio, `--format ndjson`); coverage thresholds of `packages/language` must not drop (lines 79.8 / functions 80 / branches 69.9).
**Effect**: no Effect code is changed. `compile` (`compiler/pipeline.ts:240`) is only exercised by tests through `Effect.runPromise`. `pnpm effect:check` still runs as a gate (SC-014).

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One new validator class, one new completion module, one new util, one new smoke module; everything else is an edit of an existing function. No new service in the DI module: the declared-target cache lives on the existing `EligianScopeProvider`, next to `callableActionsCache` (`eligian-scope-provider.ts:72`). |
| II / V / XX / XXV Testing, TDD | Every FR has a failing-first spec (see "Test plan"); `specs/TESTING_GUIDE.md` templates; `createTestContext()` in `beforeAll`. The SC-018 `LabelController` snapshot is written **before** the completion change. |
| III / XVII Effect | Not touched. |
| IV Clear errors | Every new diagnostic names the construct, the reason and the fix; did-you-mean via the existing `findSimilar` (`compiler/utils/string-similarity.ts:28`). |
| VI / VII Immutability | The new functions are pure reads of AST + metadata; the cache holds frozen results. |
| VIII pnpm | No install. |
| IX Grammar | No grammar change. |
| XI Biome | `pnpm check` after each task group. |
| XII No premature docs | No new README / LANGUAGE_SPEC / AGENTS.md section (phase 5 documents the feature). Only the overlays the tests require, CHANGELOG, and one *correction*: the smoke Lottie limit in `LottieController.md` and `packages/cli/README.md:406–411` (spec 058 D-L3), which FR-018 makes false (C-9). Fixing a claim the phase falsifies is not premature documentation; leaving it would ship a served overlay that contradicts the CHANGELOG. |
| XIV Windows paths | No new path code; library resolution reuses `resolveLibraryPath` (`compiler/pipeline/library-loader.ts:75`) through the scope provider. |
| XV Eligius research | `../eligius/src` read only; the fakes copy the *shape* of `../eligius/src/test/fixtures/canvas-factory.ts:33–61`, not its code. |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

These change *how* an SC is met, not what the spec requires. Each is backed by a file:line or a measured run.

- **C-1 The exit fixture needs the Lottie data in the operation data (FR-027, SC-012).** `LottieController.init` throws when neither `json` nor `animationData` is present: `if (!animationData) throw new Error(\`${this.name}: provide the animation as 'json' or 'animationData'\`)` (`ef.mjs:10093–10094`). The `url` argument is only parsed for `[freeze=…,end=…]` (`ef.mjs:10095`). The idiomatic form (`loadJson(url)` first, as in `cli/src/__tests__/__fixtures__/lottie-probe/main.eligian`) cannot smoke: `loadJson` calls the global `fetch(url)` (`ef.mjs:4391–4405`, `loadJson$1`), which is Node's in the smoke process, and fails on a relative URL. Measured: `error  start operation loadJson: loadJson: ./intro.json failed: Failed to parse URL from ./intro.json`. **Plan:** the fixture puts the animation in the operation data with `setOperationData({ json: { … } })` right before each `addController("LottieController", …)` (a minimal Lottie document inline). Measured with a fake 2D context installed (see C-3): `{"determinism": false, "problems": []}` and `{"determinism": true, "problems": []}` for exactly this shape with two `LottieController`s (one with `target: "intro"`, one without), `setParameter("intro", "frame", 0)` and `animateParameter("intro", "progress", 0, 1, "easeInOutCubic")`. The fixture keeps `intro.json` as the `url` (FR-027). SC-012's compiled-operation assertions are unchanged (`addControllerToElement` data `{ url, target }` and `{ url }`). Serving relative `loadJson` URLs in smoke is a pre-existing gap and stays out of scope (open question).
- **C-2 `CanvasController` cannot attach under the smoke window without a signal shim (FR-019).** `CanvasController` registers its context-loss listeners with `canvas.addEventListener(lost, …, { signal })` (`ef.mjs:9327–9336`), where `signal` comes from `new AbortController()` (`ef.mjs:9060`), i.e. Node's global: `installGlobals` skips keys Node already has (`smoke/dom-environment.ts:116–117`). jsdom's `EventTarget` rejects a foreign signal. Measured with only a canvas stand-in: `engine error: … at operation 'addControllerToElement' (index 2): Failed to execute 'addEventListener' on 'EventTarget': parameter 3 dictionary's 'signal' member is not of type 'AbortSignal'.` **Plan:** a window-scoped shim (`adoptForeignAbortSignals`, module 11) that accepts a non-jsdom `AbortSignal` in `addEventListener` options: the listener is added without `signal` and removed on `abort`. Measured with the shim: `setup canvas=eligius-canvas nodeSignal=true`, attach succeeds. Replacing the global `AbortController` with jsdom's was rejected: the smoke process itself (`eligian smoke`, or the child that `eligian_smoke` spawns: "The engine never runs in the server process (FR-041): the tool spawns its own `bin/cli.js`", `cli/src/mcp/tools/smoke.ts:3–4`, spawn at `:410–433`) uses Node's `fetch` and timers, which brand-check their `AbortSignal`; a process-wide swap would break the `loadJson` fetches and host-module loading in that same process. The shim touches only the jsdom window's `EventTarget.prototype`.
- **C-3 lottie-web does not load under jsdom without a 2D context; FR-018 fixes it.** lottie-web runs `canvas.getContext('2d').fillStyle = …` at module load (`node_modules/.pnpm/lottie-web@5.13.0/…/build/player/lottie.js:1118–1120`). Measured: without a stand-in `FAILED Cannot set properties of null (setting 'fillStyle')`, surfaced by Eligius as `LottieController requires the optional peer dependency 'lottie-web'` (`ef.mjs:9994–9999`); with a 2D stand-in `loaded function`. So FR-018 is also what lets the exit fixture smoke. The stand-in must be installed before the first `import('lottie-web')`; it is, because `smokeWindow()` installs it when the window is created, before `loadEligius()` (`dom-environment.ts:36–40`). lottie-web resolves from Eligius' location in the pnpm store, and `eligian check` finds it for the in-repo fixture through the root `node_modules/lottie-web` (`shamefullyHoist: true`, `pnpm-workspace.yaml:38`; `lottieInstalled`, `cli/src/check/review.ts:402–408`), so `check --max-warnings 0` sees no `lottie-web-not-installed`.
- **C-4 FR-020's timing fact holds only for a detach from *another* action (SC-009(a)).** An action's `end()` waits for its own running start operations: "Like start, the end operations wait for operations of this action that are still running" (`ef.mjs:1376–1385`, `_sequence` at `:1394–1401`), and `seek()` starts new actions only "once those ends have finished" (`ef.mjs:13488–13492`, `_runEndsThenStarts` `:14224–14243`). So the spec's SC-009(a) program (add in `at 1s..2s`'s start block, remove in its end block) makes the runner's `seek 2` wait for the pending `setup`: measured `seek 2 rejected: TIMEOUT 2s` (a `smoke-step-timeout` in the runner, which ends the run). A removal in a *different* action detaches during the run: measured with `at 1s..3s [ … addController("CanvasController", "SlowSetup", "globe") ]` and `at 2s..3s [ selectElement("#g") removeControllerFromElement("CanvasController") ]`: `> seek 2`, `aborted`, `dispose`, `ENGINE ERROR EVENT: Error in action start 'timeline-action-1-3' at operation 'addControllerToElement' (index 2): CanvasController: detached before renderer setup finished`, `seek 2 ok`. **Plan:** SC-009(a)/(b) use that two-action program. The spec's fallback ("calls `engine.destroy()` from the renderer's `setup`", spec.md:291) does not apply: it is sanctioned only when *no* runner step can detach, and one can. The spec's own program (spec.md:286) cannot pass, so SC-009(a)'s text **must be amended before tasks.md** (amendment A-1 in "Spec amendments required before tasks.md"); compliance judges against the amended text, not against this plan.
- **C-5 Steps never reject on action failures in Phase 1 (FR-020, step route).** `seek`, `switchTimeline` and `stop` report failing actions through `error` and do not reject (`ef.mjs:13488–13494`, `:13588–13591`); `_runActionMethod` "never rejects" (`ef.mjs:14087–14098`). With no `init` block (phase 2), no Phase 1 program makes a step reject with the teardown message. The step route is still implemented (FR-020) and tested by making `EligiusEngine.prototype.seek` (`ef.mjs:13509`) reject once through `vi.spyOn` (Test plan, FR-020 row).
- **C-6 Constants are referenced as `@name` (FR-007, SC-004).** `VariableReference: '@' variable=[VariableDeclaration:Identifier]` (`eligian.langium:906–907`); a bare identifier is a `ParameterReference` to an action parameter (`:920–921`). SC-004's `[0, c]` with `const c = 4` (spec.md:242), taken literally, parses as a `ParameterReference` to an undeclared parameter and gets an unresolved-reference error, so it cannot give "0 errors" as written. The tests write `[0, @c]`; `[0, @n]` with `const n = "a"` is the error case; `[0, @nope]` (unresolved) is the "unresolved constant" case; `[0, z]` with `z` an action parameter stays a bare reference. This is a spec text change, not a plan reading: amendment A-2 below.
- **C-7 `isTeardownReport` lives in its own module.** SC-009(b) stubs the predicate. A `vi.spyOn` on a module namespace does not intercept a call from inside the same ES module, so the predicate goes into `cli/src/smoke/teardown.ts`, imported by `smoke-runner.ts`; the test replaces it with `vi.mock` (Test plan, FR-020 row). The spec's New components put it in `smoke-runner.ts`; only the file changes.
- **C-8 Sequence and stagger action-call forms are FR-010 errors.** `SequenceItem.actionCall` and `StaggerBlock.actionCall` always compile to `requestAction` + `startAction` (`compiler/transformers/timeline-transformer.ts:377–447`, `:511–575`), never to a direct operation, so `animateParameter` there is not in a timeline action's start operations. Under default-deny (FR-010) their owner (`SequenceItem` / `StaggerBlock` with container property `actionCall`) is not an accepted owner: an error. No spec change needed; listed so the classifier does not "accept the item" by `$type` alone.
- **C-9 FR-018 makes spec 058's documented Lottie limit (D-L3) false; this phase corrects it.** Three places, served to agents through `eligian_docs` / `dist/docs`, say lottie-web cannot load under smoke: the `LottieController` overlay's card (`cli/src/mcp/knowledge/curriculum/controllers/LottieController.md:4`: "smoke cannot play it (lottie-web needs a canvas jsdom lacks)") and its pitfall (`:51–55`: "`lottie-web` fails at import under smoke's jsdom (no canvas), and Eligius reports it as a missing peer dependency"), and `packages/cli/README.md:406–411` (same two phrases). The test `describe('Lottie D-L3')` (`cli/src/__tests__/mcp-knowledge.spec.ts:1461–1492`) requires those exact phrases (`D_L3_PHRASES`, `:1467–1470`), so no gate catches the drift. After FR-018 (C-3) lottie-web loads, the inline-data form smokes clean (C-1), and the `loadJson` form the overlay teaches still fails, for a different reason: `loadJson` of a relative URL goes to Node's `fetch` (C-1: `loadJson: ./intro.json failed: Failed to parse URL`). Neither spec.md nor roadmap.md names D-L3 (Grep `D-L3|no canvas|LottieController.md`: no hits), so the correction is planned here (module 15, task group 10). Correcting a statement this phase makes false is not premature documentation (Constitution XII row). Because the build stage's compliance check judges only FR / SC text, and the change edits spec 058's SC-017(2) test, the correction gets its own requirement by amendment A-3 (FR-031, SC-019, FR-026 list) before tasks.md.
- **C-10 The cursor's call, argument index and string state come from `findActiveCall`, not from `detectContext` / `argumentIndexAt` / `isOffsetInStringLiteral` (FR-004, FR-030, SC-002, SC-018).** Measured on 2026-12-20 with throw-away vitest probes in `packages/language` (`ctx.parse` + `detectContext`, `findActiveCall`, `isOffsetInStringLiteral`; probe files deleted after the run), source `action testAction() [\n  addController("PinnedLabelController", "globe", [0, 0, 1], <tail>` ending at the cursor (end of file, so no later `"` can close the string):
  - `<tail>` = `"iss.`: one lexer error; `detectContext` gives `controllerName` / `controllerParameterIndex` undefined (the dropped `"` leaves no quote in the leaf text, so `detectControllerContext` returns early, `completion/context.ts:415`, `:421–423`); the recovered call has 4 args, the last a `ParameterReference` `iss` at 84–87 with the cursor at 88, so `argumentIndexAt` (`css/context-detection.ts:122–128`) returns **4**, not 3 (the `.` sits between the arg's end and the cursor); `isOffsetInStringLiteral` returns **false** (it returns `false` on an unclosed string by design, `utils/string-utils.ts:58–60`, the `return false` at `:59`). `findActiveCall` (`lsp/eligian-signature-help-provider.ts:23–44`) returns `addController`, `activeParameter` **3**.
  - `<tail>` = `"` (empty unterminated): `findActiveCall` → `addController`, 3. `<tail>` = `""` with the cursor between the quotes: 3. `"iss.")` (terminated): 3. The same `"iss.` inside `minimalProgram` (a later `"` exists, so the STRING token runs on to it, `eligian.langium:1039–1040`): `detectContext` does set `controllerName` / index 2, and `findActiveCall` → 3.
  - `addController("LabelController", "iss.` (end of file): `findActiveCall` → 1 (today's `LabelController` branch offers nothing there: same early return).
  - `animateParameter("intro", "progress", 0, 1, "ease` (end of file): `findActiveCall` → 4; `animateParameter(…, 1, "` → 4; `setParameter(` → 0.
  - **Limit:** `…, "iss.title` at end of file recovers `title` as an `OperationCall` of its own (0 args, CST at the `t`), so neither `detectContext` nor `findActiveCall` finds `addController`. SC-018 names `"iss.|` (works); a fully typed dotted key in an unterminated string with no later quote in the file gets no label items, as `LabelController` gets none today. Recorded, not fixed (no SC asks for it; a text scanner for it would duplicate the parser's recovery).
  So modules 3 and 8 locate the call with `findActiveCall` (extended to also return where the active argument starts, module 2) and decide "in a string" by scanning only the active argument's text from its start to the cursor (`endsInOpenString`, module 2), which is right for terminated and unterminated strings alike.

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads the FR / SC text verbatim, so a test that meets a plan reading but not the spec text would fail it, and planned work with no FR / SC behind it has nothing to be judged against. A-1 and A-2 fix SC texts that cannot be met as written; A-3 gives the D-L3 correction (C-9) a requirement; A-4 states how FR-014's target items and FR-003's default list combine. spec.md is amended **in the plan stage, before tasks.md is generated**, each amendment recorded as an entry in spec.md's "Review notes" (`spec.md:428`) with its reason (the C-number and the measured or grammar evidence). The plan's tests target the amended text.

- **A-1 (SC-009(a), spec.md:286; needs the user's ruling, open question 1).** Replace "in the start block of `at 1s..2s` and removes it in the end block" with "in the start block of `at 1s..3s` and removes it in the start block of `at 2s..3s`" (and "The runner's seek past `2s`" stays). Reason: C-4 (an action's end waits for its own pending start operations, `ef.mjs:1376–1385`; measured `seek 2 rejected: TIMEOUT 2s`). The paragraph at spec.md:291 (the `engine.destroy()` fallback) stays as written: its condition ("no runner step can detach") is not met. **A-1′**, only if the user prefers it: amend (a)/(b) explicitly to the `engine.destroy()`-from-`setup` run and drop the condition at :291. The plan's (a)/(b) rows follow whichever is ruled.
- **A-2 (SC-004, spec.md:242; grammar-forced, no ruling needed).** Replace "`with const c = 4` an anchor `[0, c]`" with "`[0, @c]`", "`[0, n]` … at the element `n`" with "`[0, @n]` … at the element `@n`", and "a reference to an unresolved constant" with "a reference to an unresolved constant (`[0, @nope]`)". The same change in FR-007 (spec.md:114): "So `[0, c]` with `const c = 4` … `[0, c]` with `const c = \"a\"`" becomes `[0, @c]` in both places (`[0, z]` with an action parameter `z` stays bare). Reason: C-6 (`VariableReference: '@' variable=…`, `eligian.langium:906–907`; a bare identifier is a `ParameterReference`, `:920–921`, which here would be an unresolved reference error, not 0 errors).
- **A-3 (new FR-031 and SC-019, FR-026 list; the D-L3 correction, C-9; no ruling needed: FR-018 makes the current text false).** Add after FR-030:
  - **FR-031** (spec 058 D-L3 corrected) The `LottieController` overlay's card and its smoke pitfall (`packages/cli/src/mcp/knowledge/curriculum/controllers/LottieController.md`) and the **Lottie** bullet of `packages/cli/README.md` state that `eligian smoke` loads `lottie-web` under its jsdom (canvas stand-ins, FR-018) and plays a `LottieController` whose animation is in the operation data, and that one loaded with `loadJson` from a relative url does not play, because smoke serves no fetch. Neither text says `no canvas` any more. The overlay keeps `status: constrained` and its probe (`loadJson("./anim.json")` before the attach). The test of spec 058's D-L3 (`packages/cli/src/__tests__/mcp-knowledge.spec.ts`, `describe('Lottie D-L3')`, spec 058 SC-017(2)) asserts the new phrases instead of the old ones.
  - **SC-019** **D-L3 corrected** (FR-031). In `mcp-knowledge.spec.ts`, `describe('Lottie D-L3')`, the test `it('the LottieController overlay and the README state the corrected D-L3 (spec 060 FR-031)')` (renamed from `'the LottieController overlay and the README state D-L3'`) asserts that both `LottieController.md` and `packages/cli/README.md`, with every run of whitespace flattened to one space, contain ``loads `lottie-web` under its jsdom`` and `smoke serves no fetch`, and that neither contains `no canvas`; it still asserts `status: constrained` and the probe's `loadJson("./anim.json")` before `addController("LottieController"`. The test fails against today's texts and passes after the edit.
  - **FR-026**: the list gains "`eligian smoke` loads `lottie-web` (canvas stand-ins), so a `LottieController` whose animation is in the operation data plays; one loaded with `loadJson` from a relative url still does not (smoke serves no fetch)". SC-016's named items are unchanged.
  - **Review notes** (spec.md): "Plan stage 2026-12-20: FR-031 / SC-019 added (plan C-9). FR-018 makes spec 058's documented Lottie limit D-L3 false; the overlay, the README and spec 058's SC-017(2) test (`describe('Lottie D-L3')`, `D_L3_PHRASES`) change with it. Spec 058's artifacts are not edited (they are a record of that phase); only its test and the served texts change."
- **A-4 (FR-014, SC-007 first bullet; no ruling needed: it makes FR-014 consistent with FR-003 and FR-013).** FR-003 keeps the default completion at every non-constant-list position, and FR-013 supports a non-literal `target` (an action parameter, a constant), which the default list is what offers at `setParameter(|`. So the target items are **added ahead of** the default items, not offered in place of them. FR-014's second sentence becomes: "completion offers every declared target name, once each, sorted, ahead of the default completion items, which stay (FR-003)". SC-007's first bullet becomes: "completion at `setParameter(|` offers exactly the declared names as target items (`intro` …; one declared in an imported library), sorted, without duplicates, ahead of the default completion items". Review notes entry: "Plan stage 2026-12-20: FR-014 / SC-007 state that target items are added ahead of the default list (plan module 3, A-4); replacing it would drop the action parameters and constants FR-013 supports as targets."

## Project structure

### Documentation (this phase)

```text
specs/060-canvas-rendering/phase-1-operations-controllers/
├── spec.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage
```

### Source code (touched or new)

```text
packages/language/src/
├── compiler/operations/validation/parameter-types.ts   # edit: constant-list literal check (FR-005)
├── lsp/eligian-signature-help-provider.ts               # edit: findActiveCall also returns argumentStart (C-10)
├── utils/string-utils.ts                                # edit: endsInOpenString (C-10)
├── completion/argument-value-completion.ts              # NEW: constant lists + parameter targets (FR-002, FR-004, FR-014)
├── completion/controller-completion-handler.ts          # edit: label-ID completion on every labelId param (FR-030)
├── eligian-completion-provider.ts                       # edit: call argumentValueCompletions in getCompletion
├── eligian-scope-provider.ts                            # edit: getDeclaredParameterTargets(node) + WorkspaceCache (FR-017)
├── utils/parameter-targets.ts                           # NEW: declaredParameterTargets (FR-013, FR-029)
├── validators/operation-call/frame-parameter-validator.ts  # NEW: anchor, placement, targets (FR-007, FR-010–FR-016)
├── validators/operation-call/label-parameter-validator.ts  # edit: every labelId controller param (FR-009)
├── validators/operation-call-validator.ts               # edit: delegates
├── validators/codes.ts                                  # edit: five codes
├── eligian-validator.ts                                 # edit: register the three checks
├── __tests__/                                           # new + edited specs (Test plan)
└── compiler/__tests__/frame-parameters-positional.spec.ts (+ __fixtures__/frame-parameters/)

packages/cli/src/
├── smoke/canvas-contexts.ts                             # NEW: installCanvasContexts (FR-018)
├── smoke/dom-environment.ts                             # edit: adoptForeignAbortSignals + install calls (C-2)
├── smoke/teardown.ts                                    # NEW: isTeardownReport, TEARDOWN_MESSAGE (FR-020, C-7)
├── smoke/smoke-runner.ts                                # edit: registrations seam, four routes filtered
├── mcp/knowledge/curriculum/diagnostics/*.md            # 5 new, parameter_type.md edited
├── mcp/knowledge/curriculum/operations/{setParameter,animateParameter}.md  # edited (pitfalls only)
├── mcp/knowledge/curriculum/controllers/LottieController.md  # edited: smoke limit corrected (C-9)
├── __tests__/mcp-knowledge.spec.ts                      # edit: D_L3_PHRASES → the corrected phrases (C-9)
└── __tests__/{smoke-canvas,canvas-contexts}.spec.ts (+ __fixtures__/frame-parameters/)

packages/cli/README.md                                   # edit: the Lottie smoke paragraph (:406–411, C-9)

packages/extension/media/
├── preview.ts                                           # edit: pause + timelineComplete playhead (FR-021)
└── __tests__/{preview-messages,playhead}.spec.ts        # + cases

CHANGELOG.md                                             # Unreleased → Added (FR-026)
specs/060-canvas-rendering/roadmap.md                    # D6 amendment note, added lines only (FR-028)
```

## Module design

### 1. `language/compiler/operations/validation/parameter-types.ts` (FR-005, FR-006)

Reused, verified signatures:
- `export function validateParameterTypes(signature: OperationSignature, args: any[]): ParameterTypeError[]` (`:182`; `ts_module_exports`). Constant lists return `true` unchecked at `isTypeCompatible` `:83–87`.
- `interface ParameterTypeError extends ValidationError { code: 'PARAMETER_TYPE'; parameterIndex; parameterName; expectedType; actualType }` (`validation/errors.ts:37–43`), `ValidationError.hint?: string` (`:10–15`).
- `isConstantValueArray(type): type is ConstantValue[]` (`operations/types.ts:168–172`).
- `findSimilar(query: string, candidates: Iterable<string>, maxSuggestions = 3, maxDistance = 3): string[]` (`compiler/utils/string-similarity.ts:28`).

Change: in the loop of `validateParameterTypes` (`:189`), before `isTypeCompatible`, a new branch:

```ts
if (isConstantValueArray(param.type) && arg?.$type === 'StringLiteral') {
  const allowed = param.type.map(c => c.value);
  if (!allowed.includes(arg.value)) {
    const similar = findSimilar(arg.value, allowed);
    errors.push({
      code: 'PARAMETER_TYPE',
      operationName: signature.systemName,
      message: `Parameter '${param.name}' of '${signature.systemName}' expects one of: ${allowed.join(', ')}; got "${arg.value}"`,
      parameterIndex: i,
      parameterName: param.name,
      expectedType: `one of: ${allowed.join(', ')}`,
      actualType: 'string',
      hint: similar.length > 0 ? `Did you mean: ${similar.join(', ')}?` : undefined,
    });
  }
  continue;
}
```

The comment at `:83–87` is updated (literals are now checked in `validateParameterTypes`; non-literals stay runtime). `checkParameterTypes` (`validators/operation-call/parameter-validator.ts:128–158`) is unchanged: it already reports `formatValidationMessage(error.message, error.hint)` (`utils/error-builder.ts:85–87`: `${message}. ${hint}`) with `code: error.code.toLowerCase()` = `parameter_type`, and skips `addController` (`:132–135`), so controller constant lists stay unchecked (R-2). `compile` rejects the literal through the parse stage's document validation (`compiler/pipeline/parser.ts:287–288`, `extractDocumentErrors` `:304–309`). `LINT_RULES_CHECKED_BY_ELIGIAN` unchanged (FR-006).

### 2. `language/lsp/eligian-signature-help-provider.ts` and `language/utils/string-utils.ts` (shared cursor location, C-10)

Reused: `export function findActiveCall(document: LangiumDocument, offset: number): { call: OperationCall; activeParameter: number } | undefined` (`lsp/eligian-signature-help-provider.ts:23–44`; `ts_references`: one caller, the signature help provider at `:88`). It takes the `OperationCall` containing the leaf before the offset, requires the offset to be inside its `(` … `)` (`:35–37`), and counts this call's own `,` keywords before the offset (`:40–42`; commas inside array / object arguments belong to those literals). C-10 measured it right on every terminated and unterminated case the SCs name, where `detectContext` / `argumentIndexAt` / `isOffsetInStringLiteral` are not.

Changes (no behaviour change for signature help, which ignores the new field):
- `findActiveCall` also returns `argumentStart: number`: the `end` of the last of those commas with `end <= offset`, else `open.end`. Return type `{ call: OperationCall; activeParameter: number; argumentStart: number } | undefined`.
- `utils/string-utils.ts` gains

  ```ts
  /** Whether `fragment` (an argument's text up to the cursor) ends inside a string literal, closed later or not. */
  export function endsInOpenString(fragment: string): boolean;
  ```

  A `"` or `'` opens a string, the same quote closes it, a `\` skips the next character; `true` when a string is open at the end. `"ease` → true, ` "` → true, ` ""` (cursor after the closing quote) → false, ` ` → false, ` [0, "a` → true (ruling 2026-12-20: the fragment ends inside the unterminated `"a`; it was written ` [0, "a"`, which closes the string). `isOffsetInStringLiteral` (`:32`) is unchanged: it answers a different question (a closed string on the cursor's line) and returns `false` on an unclosed one (`:59`).

The private `argumentIndexAt` (`css/context-detection.ts:122–128`) stays private and unchanged. Importing `findActiveCall` into `completion/` adds no cycle: the provider imports Langium, `vscode-languageserver` types, `../eligian-module.js` (type only), `../generated/ast.js` and `./call-signature.js` (`:8–20`), and `lsp/call-signature.ts` imports compiler, css, hover, jsdoc and utils modules, none from `completion/` (`:10–22`).

### 3. `language/completion/argument-value-completion.ts` (NEW; FR-002, FR-003, FR-004, FR-014)

```ts
import type { LangiumDocument } from 'langium';
import type { CompletionItem, CompletionList } from 'vscode-languageserver';
import type { ConstantValue } from '../compiler/operations/types.js';
import type { EligianServices } from '../eligian-module.js';

/** Constant-list values at the cursor (FR-002, FR-004), replacing the default list; null = not a constant-list position. */
export function argumentValueCompletions(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionList | null;

/** Declared-target items at argument 0 of setParameter / animateParameter (FR-014), merged ahead of the default list; [] elsewhere. */
export function parameterTargetItemsAt(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionItem[];

/** One item per constant, metadata order; exported for SC-002's synthetic preselect case. */
export function constantListItems(
  parameterName: string,
  constants: readonly ConstantValue[],
  inString: boolean
): CompletionItem[];

/** Target-name items (sorted, unique). */
export function parameterTargetItems(names: readonly string[], inString: boolean): CompletionItem[];
```

`argumentValueCompletions` keeps the spec's New components signature (`spec.md:393`, `offset: number`); the target half that row also names moves to `parameterTargetItemsAt`, because it merges instead of replacing (A-4).

Composition (all reused):
- Cursor → call, index, argument start: `findActiveCall(document, offset)` (module 2); `undefined` → `null` / `[]`. C-10: the recovered call and `activeParameter` are right for the partial call `animateParameter("a", "b", 0, 1, |` and the unterminated `…, "ease|` (both 4), so FR-004 needs no text scanner of its own.
- In-string: `endsInOpenString(text.slice(active.argumentStart, offset))` (module 2), right for the unterminated string as well (`isOffsetInStringLiteral` gives `false` there, C-10).
- Operation: `getOperationCallName(call)` (`utils/operation-call-utils.ts:20`); skip `addController` (controllers out of scope, R-2) and calls that resolve to an action (`hasOperation(name, call)` false → null). Signature: `getOperationSignature(name, call)` (`compiler/operations/index.ts:80`).
- Constant list: `param = signature.parameters[activeParameter]`; `isConstantValueArray(param.type)` → `{ items: constantListItems(param.name, param.type, inString), isIncomplete: false }`; else `null`.
- Targets (`parameterTargetItemsAt`): when `name` is `setParameter` or `animateParameter`, `hasOperation(name, call)`, and `activeParameter === 0`: `parameterTargetItems(scopeProvider.getDeclaredParameterTargets(call).names, inString)` (module 5); no declared name → `[]`.

Item shape (`constantListItems`): `label: value`, `kind: CompletionItemKind.EnumMember`, `detail: parameterName`, `documentation: c.description` when present, `insertText: inString ? value : \`"${value}"\``, `sortText: \`0_${String(i).padStart(3, '0')}\`` (keeps metadata order), `preselect: true` only on `c.isDefault`. `parameterTargetItems`: `kind: CompletionItemKind.Value`, `detail: 'parameter target'`, same quoting, sorted with `localeCompare`, deduplicated, `sortText: \`!${String(i).padStart(3, '0')}\`` (`!` sorts before Langium's `'0'` for references and `'1'` for keywords, `node_modules/langium/lib/lsp/completion/completion-provider.js:379`, `:400`, so the targets come first in the merged list).

`eligian-completion-provider.ts` `getCompletion` (`:112–139`): after `resolveStringLiteralCompletion` (`:132–135`), the tail becomes

```ts
const offset = document.textDocument.offsetAt(params.position);
const argumentValues = argumentValueCompletions(document, offset, this.services);
if (argumentValues !== null) return argumentValues;

const defaults = await super.getCompletion(document, params, cancelToken);
const targets = parameterTargetItemsAt(document, offset, this.services);
if (targets.length === 0) return defaults;
// FR-014 ahead of FR-003: the default items (action parameters, constants: non-literal targets, FR-013) stay
return { isIncomplete: defaults?.isIncomplete ?? false, items: [...targets, ...(defaults?.items ?? [])] };
```

FR-003: the replacing branch returns non-null only at constant-list positions; at argument 0 of the two parameter operations the default list is returned whole, with the target items in front (A-4), so `name` in `action f(name) [ setParameter(| … ]` is still offered when a target is declared. With no declared target the result is the default list itself. CSS class/selector (`css-completion-handler.ts`, inside `super`), controller name / label ID (`resolveStringLiteralCompletion`, runs first), timeline names and key names (`:118–129`, run first) are untouched; none of their positions is a constant-list parameter (class names / selectors are `ParameterType:className` / `selector`).

### 4. `language/utils/parameter-targets.ts` (NEW; FR-013, FR-029)

```ts
import type { ActionScopeRoot, LibraryResolver } from './action-scope.js';

export const TARGET_DECLARING_CONTROLLERS = ['CanvasController', 'LottieController'] as const;
/** Call argument index of `target` for both (metadata: Canvas `renderer, target, …`; Lottie `url, target`). */
export const TARGET_ARGUMENT_INDEX = 2;

export interface DeclaredTargets {
  readonly names: readonly string[]; // sorted, unique
  readonly open: boolean;
}

export function declaredParameterTargets(
  root: ActionScopeRoot,
  resolveLibrary: LibraryResolver
): DeclaredTargets;
```

Reused: `type ActionScopeRoot = Program | Library` (`utils/action-scope.ts:36`), `type LibraryResolver = (fromUri: URI, importPath: string) => Library | undefined` (`:43`), `getLibraryImportsOf(root: ActionScopeRoot): LibraryImport[]` (`:67`), `hostControllers(context: AstNode | undefined): HostController[]` (`compiler/operations/host-operations.ts:44`, `ts_module_exports`), `AstUtils.streamAllContents`, `AstUtils.getDocument`, `isOperationCall`, `isStringLiteral` (generated guards, Grep `generated/ast.ts`).

Algorithm (pure, no I/O, FR-017): host names = `hostControllers(root)` (a `Program` root; a `Library` has no extensions import, so the set is empty there). Work list starting at `root`, `visited` by document URI (import cycles). For each root: every `OperationCall` named `addController` whose `args[0]` is a `StringLiteral`: if its value is in `TARGET_DECLARING_CONTROLLERS`, `args[2]` absent → nothing, a `StringLiteral` → add its value, anything else → `open = true`; else if the value is a host controller name → `open = true` (FR-029: only a call counts). Then each library import with a `path`: `resolveLibrary(AstUtils.getDocument(root).uri, imp.path)`; an unresolved library contributes nothing (edge case "a library not loaded yet"). Private actions are walked (the whole library AST is streamed). `PinnedLabelController` is never a declaration (FR-013).

### 5. `language/eligian-scope-provider.ts` (FR-017)

Reused: `class EligianScopeProvider extends DefaultScopeProvider` (`:54`), `callableActionsCache: WorkspaceCache<string, readonly CallableAction[]>` (`:72`, built `:77`), `getActionScopeRoot(node)` (`utils/action-scope.ts:59`), the private `resolveLibrary: LibraryResolver` (`:168–174`, via `resolveLibraryPath` `compiler/pipeline/library-loader.ts:75`).

Added:

```ts
private readonly parameterTargetsCache: WorkspaceCache<string, DeclaredTargets>;

/** The declared parameter targets of the Program or Library containing `node` (FR-013, FR-017). */
public getDeclaredParameterTargets(node: AstNode): DeclaredTargets;
```

Same shape as `getCallableActions` (`:145–157`): root via `getActionScopeRoot`; no root → `{ names: [], open: false }`; key = document URI; `this.parameterTargetsCache.get(key, () => declaredParameterTargets(root, this.resolveLibrary))`. `WorkspaceCache` is cleared on any document change in the workspace, so a library edit reaches the program after the next validation (SC-007 cache case). In the compiler the same scope provider class runs on the compiler's shared services (`compiler/transformers/library-imports.ts:76–82` shows the same resolution there), so `compile` and the IDE agree.

### 6. `language/validators/operation-call/frame-parameter-validator.ts` (NEW; FR-007, FR-008, FR-010–FR-016, FR-029)

```ts
export type AnimateParameterPlacement = 'start' | 'open-range' | 'in-end' | 'action-body' | 'other';

/** Default-deny classifier (FR-010–FR-012): walks $container / $containerProperty from the call. */
export function animateParameterPlacement(call: AstNode): AnimateParameterPlacement;

export class FrameParameterValidator extends BaseValidator {
  checkPinnedLabelAnchor(operation: OperationCall, accept: ValidationAcceptor): void;
  checkAnimateParameterPlacement(operation: OperationCall, accept: ValidationAcceptor): void;
  checkParameterTarget(operation: OperationCall, accept: ValidationAcceptor): void;
}
```

Reused: `BaseValidator` (`validators/base-validator.ts:16–35`, `getProgram`), `getOperationCallName` (`utils/operation-call-utils.ts:20`), `hasOperation(name: string, context?: AstNode): boolean` (`compiler/operations/index.ts:101`), `diagnosticCode<const C extends DiagnosticCode>(code: C): C` (`validators/codes.ts:201`), `findSimilar` (above), the scope provider cast used by `ListenerActionValidator` (`validators/operation-call/listener-action-validator.ts:28`: `this.services.references.ScopeProvider as EligianScopeProvider`), generated guards `isTimedEvent`, `isInlineEndableAction`, `isSequenceItem`, `isSequenceBlock`, `isStaggerBlock`, `isTimelineLifecycle`, `isForStatement`, `isIfStatement`, `isWithStatement`, `isRegularActionDefinition`, `isEndableActionDefinition`, `isEventActionDefinition`, `isArrayLiteral`, `isStringLiteral`, `isNumberLiteral`, `isUnaryExpression`, `isVariableReference`, `isParameterReference`, `isSystemPropertyReference` (all present once in `generated/ast.ts`, Grep).

**Placement classifier** (FR-010–FR-012). Walk up: `node = call`, `property = call.$containerProperty`, `owner = call.$container`; while `owner` is a `ForStatement` / `IfStatement` / `WithStatement` (properties `body`, `thenOps`, `elseOps`; an `else if` is an `IfStatement` in `elseOps`), step up once more. Then classify `(owner.$type, property)` against an explicit **allow table**; anything not in it is `'other'` (default-deny, so phase 2's `InitBlock` is an error until a requirement adds a row):

| owner `$type` | property | result | grammar |
|---|---|---|---|
| `TimedEvent` | `action` (bare `OperationCall` / `for` / `if`) | `start` | `eligian.langium:656–660` |
| `InlineEndableAction` | `startOperations` | `start` | `:731–733` |
| `InlineEndableAction` | `endOperations` | `in-end` | `:731–733` |
| `SequenceItem` | `startOps` | `start` | `:693–696` |
| `SequenceItem` | `endOps` | `in-end` | |
| `SequenceBlock` | `prelude` | `start` | `:675–677` |
| `SequenceBlock` | `postlude` | `in-end` | |
| `StaggerBlock` | `startOps` | `start` | `:717–721` |
| `StaggerBlock` | `endOps` | `in-end` | |
| `TimelineLifecycle` | `operations`, `kind === 'enter'` | `open-range` | `:614–618` |
| `TimelineLifecycle` | `operations`, `kind === 'leave'` | `in-end` | |
| `RegularActionDefinition` | `operations` | `action-body` | `:348–350` |
| `EndableActionDefinition` | `startOperations` / `endOperations` | `action-body` | `:352–355` |
| anything else (`EventActionDefinition`, `InteractionStatement`, `SequenceItem.actionCall`, `StaggerBlock.actionCall` (C-8), a future `InitBlock`) | | `other` | |

`checkAnimateParameterPlacement`: only when `getOperationCallName(op) === 'animateParameter'` and `hasOperation('animateParameter', op)`. One diagnostic at the call (`node: operation`, `property: 'operationName'`):
- `action-body` → error `animate-parameter-placement`: *"animateParameter only works in the start operations of a timeline action; here it throws at runtime. Calling this action from a timed event does not help: a call starts the action as an action of its own (requestAction + startAction). Put animateParameter directly in the start block of an at event: at 2s..6s [ animateParameter(…) ]"*;
- `other` → error `animate-parameter-placement`: the first sentence plus *"Put animateParameter directly in the start block of an at event: at 2s..6s [ animateParameter(…) ]"* (event actions get the same text);
- `open-range` → warning `animate-parameter-open-range`: *"animateParameter in 'on enter' ramps over the whole timeline (its action runs from 0 to the timeline's end); on a timeline without a finite duration the value stays at 'from'. For a ramp over a range, put it in the start block of an at event."* (facts: `timeline-transformer.ts:276–279`, `../eligius/src/action/action-progress.ts:39–45`);
- `in-end` → warning `animate-parameter-in-end`: *"animateParameter in an end block or 'on leave' acts at most once, like setParameter: its binding is released at the next frame. Use setParameter to set the final value."*;
- `start` → nothing.

**Anchor** (`checkPinnedLabelAnchor`, FR-007, FR-008): only `addController` with `args[0]` a `StringLiteral` `"PinnedLabelController"`; `anchor = args[2]`; absent → return (FR-008: `checkControllerCall` reports `missing_required_parameter`, `label-parameter-validator.ts:103–116`). Accept a non-empty `StringLiteral` (whitespace counts) or a non-empty `ArrayLiteral` whose every element is: a `NumberLiteral`; a `UnaryExpression` with `op === '-'` and a `NumberLiteral` operand; a `ParameterReference` or `SystemPropertyReference` (unchecked, R-6); a `VariableReference` whose `variable.ref` is undefined (unchecked; the linker reports it) or whose `ref.value` is a number literal / negated number literal. A `VariableReference` to any other value → one error **at that element**, naming the constant and its kind (`string`, `boolean`, `array`, `object`, `time`, `null`, `expression`): *"The constant 'n' holds a string, not a number: every element of a point anchor must be a number."* A whole argument that is a `ParameterReference`, `VariableReference`, `SystemPropertyReference`, `PropertyChainReference`, `BinaryExpression` or `UnaryExpression` is not checked. Anything else (`[]`, `""`, `["a"]`, `[true]`, `[[0]]`, `42`, `true`, `{}`, a time) → one error at the argument, code `invalid-pinned-label-anchor`: *"The anchor of PinnedLabelController must be a non-empty array of numbers (a point, e.g. [0, 0, 1]) or a non-empty string (a named anchor, e.g. \"ISS\")."* An array with several bad literal elements still gives one error, at the argument.

**Targets** (`checkParameterTarget`, FR-015, FR-016, FR-029): only `setParameter` / `animateParameter` operations; `args[0]` must be a `StringLiteral`; `this.getProgram(operation)` undefined (a library document) → return. `targets = scopeProvider.getDeclaredParameterTargets(operation)`; `targets.open` → return; value in `targets.names` → return. Else one warning at `args[0]`, code `unknown-parameter-target`: *"Parameter target 'intr' is not declared by a CanvasController or LottieController in this program (declared: 'intro'). Did you mean: intro? A host may register the target itself (a host controller's addParameterTarget, or the host's code), so this is a warning."*; with no declared names *"(none is declared)"*; the did-you-mean sentence only when `findSimilar(value, targets.names)` is non-empty.

Registration: `OperationCallValidator` (`validators/operation-call-validator.ts:23–85`) gains a `frameParameters: FrameParameterValidator` collaborator and three delegates; `eligian-validator.ts` `operationCallChecks.OperationCall` (`:166–180`) appends `v.operationCall.checkPinnedLabelAnchor`, `checkAnimateParameterPlacement`, `checkParameterTarget`.

### 7. `language/validators/operation-call/label-parameter-validator.ts` (FR-009)

Reused: `checkControllerCall(operation, accept)` (`:55`), `controllerMetadata(name: string, context: AstNode | undefined): ControllerMetadata | undefined` (`compiler/operations/host-operations.ts:132`), `validateLabelID(documentUri: string, labelId: string, registry: LabelRegistryService): LabelIDValidationError | undefined` (`type-system-typir/validation/label-id-validation.ts:47`), private `reportLabelIDError(...)` (`:188–211`), private `ensureLabelsImportsRegistered(program, uri)` (`:225`).

Change: replace the block `if (controllerName === 'LabelController' && this.services) { … paramArgs[0] … }` (`:132–169`) with: `labelIndices = controller.parameters.flatMap((p, i) => p.type === 'ParameterType:labelId' ? [i] : [])`; none → return; then the same program / registry / `labelsFileUri` / `languageCodes` setup as today, and for each index a `StringLiteral` `paramArgs[i]` → `validateLabelID` → `reportLabelIDError` (same code, message and quick-fix data). `ControllerParameterMetadata.type: string | Array<{ value: string }>` (`controllers.generated.ts:10–23`), so a constant-list type never equals the string. The two existing `LabelController` tests (`__tests__/controller-validation.spec.ts:259`, `:302`) run unchanged.

### 8. `language/completion/controller-completion-handler.ts` (FR-030)

Reused: `resolveStringLiteralCompletion(document, params, services): CompletionList | null` (`:24`), `CursorContext.operationCall` / `controllerName` / `controllerParameterIndex` (`completion/context.ts:79`, `:94`, `:97`), `getLabelIDCompletions(documentUri, labelRegistry): CompletionItem[]` (`completion/controllers.ts:71`), `controllerMetadata` (above), `findActiveCall` and `endsInOpenString` (module 2), `getOperationCallName` (`utils/operation-call-utils.ts:20`), the generated `isStringLiteral`.

Change: the early `if (cursorContext.isInControllerName)` branch (`:35–58`, argument 0) stays as it is. The `else if (cursorContext.controllerName === 'LabelController' && cursorContext.controllerParameterIndex === 1)` branch (`:59–69`) is replaced by a path that does **not** read `controllerName` / `controllerParameterIndex` (C-10: in the unterminated `…, "iss.|` at the end of a file `detectControllerContext` returns early on its quote test, `context.ts:415`, `:421–423`, so both are undefined):

```ts
const active = findActiveCall(document, offset);
if (active && active.activeParameter >= 1 && getOperationCallName(active.call) === 'addController') {
  const first = active.call.args[0];
  const name = isStringLiteral(first) ? first.value : undefined;
  const param = name ? controllerMetadata(name, active.call)?.parameters[active.activeParameter - 1] : undefined;
  const text = document.textDocument.getText();
  if (param?.type === 'ParameterType:labelId' && endsInOpenString(text.slice(active.argumentStart, offset))) {
    return { items: getLabelIDCompletions(document.uri.toString(), services.labels.LabelRegistry), isIncomplete: false };
  }
}
```

- The call index comes from the call's own commas (module 2), so it is 3 at `PinnedLabelController`'s `translationKey` after an array anchor; the old `controllerParameterIndex` counts completed **quoted strings** only (`context.ts:432–433`) and gives 2 there.
- The controller name comes from `args[0]`, a `StringLiteral`, which C-10 found intact in every recovered call (`"PinnedLabelController"` at 38–61, also with the lexer error).
- "In a string-literal argument" (FR-030) is `endsInOpenString` on the active argument's text, so the unterminated case is in a string even though `isOffsetInStringLiteral` says `false` there (C-10). The label items' `insertText` is the bare ID in every case (`getLabelIDCompletions`, `completion/controllers.ts:100–107`), which is today's quote handling for `LabelController`.
- **The unterminated case goes through this AST path**: `findActiveCall` returns `addController`, `activeParameter` 3 for `addController("PinnedLabelController", "globe", [0, 0, 1], "iss.|` at the end of a file (C-10), where `detectContext` gives nothing. `LabelController` at `addController("LabelController", "|")`: `activeParameter` 1, `parameters[0]` = `translationKey`, `ParameterType:labelId` (`controllers.generated.ts`), the same `getLabelIDCompletions` call: identical result (SC-018 snapshot guards the terminated case). As a side effect `LabelController`'s unterminated `"iss.|` at the end of a file gains the label items it lacks today (FR-030's generalisation; FR-003 keeps its existing results).
- Limit (C-10): an unterminated `"iss.title|` with no later quote in the file gets no label items, as today.
- `addController("PinnedLabelController", "|")` (`target`, `ParameterType:string`) → no label items; the branch returns nothing and the default path runs (`argumentValueCompletions` skips `addController`, `parameterTargetItemsAt` covers only the two parameter operations), so no target item either (SC-018, D-7).

### 9. `language/validators/codes.ts` (FR-025)

Append to `SOURCES` under a new comment `// Validator codes added in spec 060 phase 1`: `'invalid-pinned-label-anchor'`, `'animate-parameter-placement'`, `'animate-parameter-open-range'`, `'animate-parameter-in-end'`, `'unknown-parameter-target'`, all `'validator'`. They match `^[a-z]+(-[a-z]+)*$` (`__tests__/diagnostic-code-registry.spec.ts:291–293`).

### 10. `cli/smoke/canvas-contexts.ts` (NEW; FR-018)

```ts
/** Replace HTMLCanvasElement.prototype.getContext on `window` with per-(canvas, type) fakes. */
export function installCanvasContexts(window: Window & typeof globalThis): void;
```

Shape after `../eligius/src/test/fixtures/canvas-factory.ts:33–61` (`IFake2DContext`, `IFakeWebGLContext`, `IFakeLoseContextExtension`) and `installFakeContexts` (`:103`), written from scratch (import ban), no `vi`:
- `WeakMap<HTMLCanvasElement, Map<string, object>>`; `getContext(type)` returns the cached fake for `'2d'` / `'webgl'` / `'webgl2'`, `null` otherwise (no call into jsdom's original, so no "Not implemented" in `jsdomMessages`, `dom-environment.ts:16`).
- **2D**: a plain object with `canvas`, writable state fields with the HTML defaults (`fillStyle` / `strokeStyle` `'#000000'`, `font` `'10px sans-serif'`, `globalAlpha` 1, `lineWidth` 1, `lineCap` `'butt'`, `lineJoin` `'miter'`, `textAlign` `'start'`, `textBaseline` `'alphabetic'`, `globalCompositeOperation` `'source-over'`, `imageSmoothingEnabled` true, `shadowBlur` 0, `shadowColor` `'rgba(0, 0, 0, 0)'`, `filter` `'none'`), and every method of `CanvasRenderingContext2D` as a no-op returning `undefined`, except: `measureText` → a `TextMetrics`-shaped object with zero widths / boxes; `getImageData` / `createImageData(w, h)` → `{ width, height, data: new Uint8ClampedArray(w * h * 4), colorSpace: 'srgb' }`; `createLinearGradient` / `createRadialGradient` / `createConicGradient` → `{ addColorStop() {} }`; `createPattern` → `{ setTransform() {} }`; `getLineDash` → `[]`; `getTransform` → `{ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }`; `isPointInPath` / `isPointInStroke` / `isContextLost` → `false`; `getContextAttributes` → `{}`. lottie-web needs `fillStyle` and `fillRect` at load (C-3).
- **WebGL / WebGL2**: a `Proxy` over a target with `canvas`, `viewport`, `clear`, `drawArrays` no-ops, `isContextLost()` (lost flag), `getExtension(name)` (one lose-context object per context for `'WEBGL_lose_context'` whose `loseContext()` / `restoreContext()` set / clear the flag; `null` for any other name); any other member read returns a no-op function returning `undefined` (FR-018).
- No `console.*`, no `process.std*` writes.
- Module evaluation is declarations only (no top-level patch, no value import of `jsdom`): the module is in `eligian mcp`'s static graph (Build integration, MCP start path). The same holds for `teardown.ts` (module 12).

### 11. `cli/smoke/dom-environment.ts` (FR-018, C-2)

Reused: `smokeWindow(): Promise<Window & typeof globalThis>` (`:19`), `stubMissingBrowserApis(window)` (`:67`, matchMedia / ResizeObserver / IntersectionObserver no-ops at `:79–99`, kept as they are, D-1).

Added:

```ts
/**
 * jsdom's EventTarget rejects an AbortSignal that is not its own; Eligius creates its
 * AbortControllers from the global (Node's). Accept a foreign signal: add without it,
 * remove on abort (CanvasController's context-loss listeners, C-2).
 */
export function adoptForeignAbortSignals(window: Window & typeof globalThis): void;
```

Patches `window.EventTarget.prototype.addEventListener` only: when `options` is an object with a `signal` that is not `instanceof window.AbortSignal`: an aborted signal → return without adding; else add with the options minus `signal`, and `signal.addEventListener('abort', () => this.removeEventListener(type, listener, rest), { once: true })`. A jsdom signal or no signal takes the original path. The smoke window's `smokeWindow` calls `stubMissingBrowserApis`, `adoptForeignAbortSignals`, `installCanvasContexts`, then `installGlobals` (`:28–29`). Once per process, before Eligius and lottie-web are imported (`loadEligius`, `:36–40`).

### 12. `cli/smoke/teardown.ts` (NEW; FR-020, C-7)

```ts
export const TEARDOWN_MESSAGE = 'CanvasController: detached before renderer setup finished';
/** A runtime report that is a detach during renderer setup: never a smoke problem (FR-020, R-4). */
export function isTeardownReport(message: string): boolean; // message.includes(TEARDOWN_MESSAGE)
```

### 13. `cli/smoke/smoke-runner.ts` (FR-019, FR-020)

Reused: `interface SmokeOptions` (`:102–128`; test-only precedent `onReferenceEngine` `:121–127`), `smokeConfig(config, map, options?): Promise<SmokeResult>` (`:147`), `loadHostModule(host): Promise<{ registrations: HostRegistrations; missing: string[] }>` (`dev/host-module.ts:21`), `HostRegistrations { operations; controllers; functions }` (`:14–18`, unchanged), `IEligiusResourceRegistrations { operations?; functions?; controllers?; templates?; json?; renderers?; override? }` (`locale-manager-7a5b3126.d.mts:2130–2173`), `EligiusResourceImporter(registrations?: IEligiusResourceRegistrations)` (`index.d.mts`, constructor doc: a name in more than one map throws).

Changes:
1. `SmokeOptions` gains

   ```ts
   /**
    * Test-only (spec 060 FR-019, R-5): resources merged into the engine's registrations, map by
    * map, after the host module's (a name in both: this one). smoke-command, eligian_smoke and
    * the CLI never set it.
    */
   readonly registrations?: Partial<IEligiusResourceRegistrations>;
   ```

   `IEligiusResourceRegistrations` is imported as a type from `'eligius'`.
2. After the host block (`:212–234`): `const resources: IEligiusResourceRegistrations = mergeRegistrations(registrations, options.registrations)`, where the local `mergeRegistrations` spreads each map kind (`operations`, `controllers`, `functions`, `renderers`, `templates`, `json`) as `{ ...host[kind], ...test[kind] }` and leaves out empty kinds; `createEngine` (`:235–238`) passes `resources` to `new EligiusResourceImporter(…)`. Determinism and scenario engines go through the same `createEngine`, so they get the same resources.
3. The four routes call `isTeardownReport` (imported from `./teardown.js`) first:
   - engine `error` (`:239–251`): `if (isTeardownReport(info.message)) return;`
   - `console.error` (`:409–414`): after the `(node:` filter, `if (isTeardownReport(text)) return;` (the line stays swallowed);
   - unhandled rejection (`:432–438`): `if (isTeardownReport(describe(reason))) return;`
   - step rejection: `step` (`:254–257`) becomes `await withTimeout(Promise.resolve(run()).catch(settleTeardown), timeout, what)`, with `const settleTeardown = (error: unknown) => { if (isTeardownReport(describe(error))) return undefined; throw error; }`. A `StepTimeoutError` is created by `withTimeout` itself and never reaches `settleTeardown`, so a never-settling setup stays `smoke-step-timeout` (SC-009(d)). `SMOKE_CODES` (`:44–61`) unchanged.

Stdout/stderr: nothing new is written; filtered reports are dropped silently.

### 14. `extension/media/preview.ts` (FR-021)

Reused: `bindEngineListeners(current: IEligiusEngine)` (`:203–247`), `reportPlayhead(current, position, now = false)` (`:249–263`, `PLAYHEAD_INTERVAL_MS = 250`), `EngineEvents.pause: []` and `timelineComplete: []` (`locale-manager-7a5b3126.d.mts:1319`, `:1333`).

Append to `engineListenerRemovers`:

```ts
// 4.4.0 pauses exactly; the throttled 'time' before it may not have been posted
current.on('pause', () => reportPlayhead(current, current.position, true)),
// The duration is reported once more before the end; post it unthrottled too
current.on('timelineComplete', () => reportPlayhead(current, current.position, true)),
```

The `timeline-pause` / `timeline-complete` eventbus handlers (`:748–763`) are unchanged (FR-022). `playhead.ts`, `smoke/determinism.ts`, `dev/client-runtime.ts` and `smoke/media-clock.ts` are audited only (SC-011, recorded in `compliance.md`).

### 15. Knowledge overlays (FR-023–FR-025)

Format of a diagnostic overlay (`curriculum/diagnostics/unknown-listener-action.md`): frontmatter `code: <code>`, then one paragraph `**Cause:** … **Fix:** …`. New files: `invalid-pinned-label-anchor.md`, `animate-parameter-placement.md`, `animate-parameter-open-range.md`, `animate-parameter-in-end.md`, `unknown-parameter-target.md`. `parameter_type.md` gains one sentence: a string literal outside an operation parameter's list of allowed values (easings, `insertionType`, …) is this error, with a did-you-mean hint.

`operations/animateParameter.md`: Pitfalls name `animate-parameter-placement` (error), `animate-parameter-open-range` and `animate-parameter-in-end` (warnings), and `unknown-parameter-target` (a warning a host-registered target may leave). `operations/setParameter.md`: Pitfalls name `unknown-parameter-target`. The `card:` lines stay as they are (FR-024). The probes (` ```eligian probe `, `setParameter.md:8–19`, `animateParameter.md:8–17`) stay **unchanged**: no FR asks for them to change; `compileProbe` (`scripts/generate-knowledge.ts:231–244`) rejects only on a compile error and the overlay probe test (`mcp-knowledge.spec.ts:981`) only compiles, so the new `unknown-parameter-target` warning fails nothing. Adding a declaring `addController` would either teach an attach without the animation data (a runtime failure the `LottieController` overlay warns against) or, with inline `setOperationData({ json })`, splice a Lottie document into the served docs (`spliceProbes`, `:250+`) and teach the C-1 smoke workaround against the overlays' own Idioms (`addController("LottieController", url, "intro")`, `setParameter.md:24`, `animateParameter.md:28`). The inline-JSON form stays confined to the exit fixture (C-1). Controller statuses (`mcp-knowledge.spec.ts:1191–1198`) and the AGENTS block (`instructions.ts:178`, `:194–198`) are untouched: diagnostic overlays are not index entries.

**Lottie smoke limit corrected (C-9; FR-031 / SC-019 by amendment A-3).** `controllers/LottieController.md` (`status: constrained` kept; `mcp-knowledge.spec.ts:1482` asserts it):
- card (`:4`): the clause "smoke cannot play it (lottie-web needs a canvas jsdom lacks)" becomes "smoke plays it when the animation is in the operation data, but not one loaded with loadJson from a relative url (smoke serves no fetch)"; the card stays ≤ 120 words (`mcp-knowledge.spec.ts:1150`);
- pitfall (`:51–55`) becomes: "`eligian smoke` loads `lottie-web` under its jsdom (canvas stand-ins) and plays a `LottieController` whose animation is in the operation data. It cannot play one loaded with `loadJson` from a relative url: smoke serves no fetch, so `loadJson` fails (`loadJson: ./anim.json failed: Failed to parse URL …`), a `smoke-engine-error` (smoke exits 1). This is a known limit of smoke, not a defect of the program; verify it in a browser (`dev`)."
- the probe (`loadJson("./anim.json")` before the attach) is unchanged; the D-L3 test asserts that order (`:1484–1490`).

`packages/cli/README.md:406–411`, the **Lottie** bullet, is replaced by the same content in README prose: "`eligian smoke` loads `lottie-web` under its jsdom (canvas stand-ins), so a `LottieController` whose animation is in the operation data smokes clean. One loaded with `loadJson` from a relative url does not: smoke serves no fetch, so `loadJson` fails with a `smoke-engine-error` and the run exits 1. This is a known limit of smoke, not a defect of the program; verify it in a browser with `eligian dev`."

`cli/src/__tests__/mcp-knowledge.spec.ts`, `describe('Lottie D-L3')` (`:1461–1492`): `D_L3_PHRASES` (`:1467–1470`) becomes `["loads \`lottie-web\` under its jsdom", 'smoke serves no fetch']` (two phrases present verbatim in both texts after whitespace flattening; the README wording is aligned to contain them), the `it` is renamed to `'the LottieController overlay and the README state the corrected D-L3 (spec 060 FR-031)'` (SC-019), and the comment at `:1461` changes from "documented, not fixed" to "corrected by spec 060 phase 1 (FR-018): lottie-web loads; relative loadJson urls do not". A negative assertion is added: neither text contains `no canvas`.

### 16. CHANGELOG and roadmap (FR-026, FR-028)

CHANGELOG `## Unreleased` gets `### Added` **above** the existing `### Changed` (`CHANGELOG.md:9–13`), whose three bullets are not touched (SC-016: no `-` lines in the diff). One bullet, **Canvas operations in the DSL (spec 060 phase 1).**, naming: completion and checking of constant-list values (the 13 easings, `insertionType`, …; a did-you-mean on a misspelt value); `invalid-pinned-label-anchor`; the label-ID check and completion on every label-ID controller parameter (`PinnedLabelController`'s `translationKey`); `animate-parameter-placement` and the warnings `animate-parameter-open-range` / `animate-parameter-in-end`; target completion for `setParameter` / `animateParameter` and `unknown-parameter-target` (no warning when a host controller is called); `eligian smoke` can attach a `CanvasController`, and loads `lottie-web` (canvas stand-ins), so a `LottieController` whose animation is in the operation data plays (one loaded with `loadJson` from a relative url still does not: smoke serves no fetch); the preview posts the exact pause position. This wording matches the corrected `LottieController.md` / README (module 15, C-9); the Lottie clause is in FR-026's list by amendment A-3.

Roadmap §3: a paragraph added **after** the decisions table (after the D7 row, `roadmap.md:53`, separated from it by the existing blank line `:54` and followed by a blank line before `## 4. Phases` `:55`). A `>` line between two table rows would end the table and leave the D7 row as a stray paragraph, so the note does not go between the rows; it stays in §3, under D6, and the diff is added lines only (SC-017):

**D6 amendment (user ruling 2026-12-20, spec 060 phase 1 FR-012 / FR-028):** `animateParameter` in an end list of a timeline action (`at` end block, a sequence item's end block, `sequence … then [ … ]`, a stagger end block) and in `on leave` is a warning `animate-parameter-in-end` ("use `setParameter`"), not an error; in `on enter` it is a warning `animate-parameter-open-range`. Elsewhere outside a timeline action's start operations it stays an error (`animate-parameter-placement`).

## Data and generation

No new generated artifact. The inputs are the phase 0 outputs `registry.generated.ts` and `controllers.generated.ts` (gitignored, rebuilt by `pnpm build`; roadmap §2). `pnpm -C packages/cli build` regenerates `dist/docs` from the curriculum (`generate:knowledge`), which picks up the five overlays; `requireFreshBundle()` guards the specs that read `dist/docs` (`cli/src/__tests__/fresh-bundle.ts:44`). The drift tests are the existing ones: "no code lacks an overlay" (`mcp-knowledge.spec.ts:804–814`) and "the registry is exactly the baseline plus the new codes" (`diagnostic-code-registry.spec.ts:281–287`).

## Test plan

Language specs use `createTestContext()` in `beforeAll` and `getErrors` / `getWarnings` (`test-helpers.ts:496`, `:513`); multi-document cases use `setupDocuments(ctx, [{ uri, content }])` (`:650`); completion uses `ctx.services.Eligian.lsp.CompletionProvider.getCompletion(document, { textDocument, position })` as `controller-completion.spec.ts:43–56` does. Sources follow the grammar (C-6: constants as `@name`).

| FR / SC | Spec file | describe / it | Assertions |
|---|---|---|---|
| FR-001 / SC-001 | `language/src/compiler/__tests__/frame-parameters-positional.spec.ts` (+ `__fixtures__/frame-parameters/{main.eligian?, layout.html, styles.css, locales.json}` for (g)) | `describe('H2 positional orders')`, `it('(a) setParameter')` … `it('(h) PinnedLabelController named anchor')` | `await Effect.runPromise(compile(source, { sourceUri }))`; find the operation by `systemName`; `expect(op.operationData).toEqual(…)` and `expect(Object.keys(op.operationData)).toEqual([...])`; (b) `not.toHaveProperty('easing')`; (e) the `getControllerInstance` / `addControllerToElement` pair in order. (g) uses a `languages { * "en-US" "English" }` block and `locales "./locales.json"` with `iss.title`, `sourceUri` in the fixture dir. |
| C-10 (module 2) | `language/src/utils/__tests__/string-utils.spec.ts`, `language/src/lsp/__tests__/signature-help-and-inlay-hints.spec.ts` | `describe('endsInOpenString')`: `it.each` over the fragments of module 2; `describe('findActiveCall argumentStart')`: `it.each` over the C-10 sources | `endsInOpenString('"ease')` true, `(' ""')` false, `(' ')` false, `(' [0, "a')` true (ruling 2026-12-20), an escaped quote `('"a\\"b')` true; `findActiveCall` on each C-10 source (end of file): `getOperationCallName(call)` and `activeParameter` as measured (`addController` / 3 for `"iss.`, `"`, `""`; `addController` / 1 for the `LabelController` source; `animateParameter` / 4; `setParameter` / 0), and `text.slice(argumentStart, offset)` equals the active argument's text (` "iss.`, ` "ease`, empty for `setParameter(`); the existing signature-help tests run unchanged. |
| FR-002, FR-004 / SC-002 | `language/src/__tests__/constant-list-completion.spec.ts` | `describe('constant-list completion')`: `it('offers the 13 easings at argument 4')`, `it('inside an open string: bare values')`, `it('in an unterminated call')`, `it('in an unterminated string at the end of the file: bare values')`, `it('preselects the default (synthetic list)')`, `it('is generic: setElementContent insertionType')` | `items.map(i => i.label)` equals the 13 H2 values in order; every `detail === 'easing'`; `linear.insertText` `'"linear"'` vs `'linear'`, and `'linear'` (bare) for the unterminated `…, 1, "ease|` at the end of the file (C-10: `isOffsetInStringLiteral` would say not in a string there); `constantListItems('p', [{ value: 'a' }, { value: 'b', isDefault: true }], false)` → only `b.preselect === true`; `insertionType` labels `['overwrite','append','prepend']`. |
| FR-003 | same file | `it('leaves other argument positions to the default completion')` | at `addClass("|")` the CSS items are still returned (with `setupCSSRegistry`); at `animateParameter(|` and `setParameter(|` (index 0) in a program that declares **no** target, the result's labels equal those of `DefaultCompletionProvider.prototype.getCompletion.call(provider, document, params)` at the same position (the `super` path of `eligian-completion-provider.ts:139`; `DefaultCompletionProvider` from `langium/lsp`, imported at `:23`), and that default list is asserted non-empty first (so `{ items: [] }` in place of `null` fails). `it('target items join the default list')` (FR-003 with FR-013 / FR-014, A-4): `action f(name) [ setParameter(| ]` in a program whose `on enter` declares the target `intro` (`addController("LottieController", "./intro.json", "intro")`): the labels equal `['intro', ...defaultLabels]` (`toEqual`, where `defaultLabels` comes from the same `DefaultCompletionProvider.prototype.getCompletion.call` at that position), and both `intro` and `name` are among them; sorting the items by `sortText ?? label` puts `intro` first. |
| FR-005, FR-006 / SC-003 | `language/src/__tests__/constant-list-validation.spec.ts` | `it('a misspelt easing: one parameter_type error with did-you-mean')`, `it('linear: 0 errors')`, `it('a reference argument: 0 errors')`, `it('generic: insertionType "overwritee"')`, `it('controller lists stay unchecked: KeyboardController scope')`, `it('compile rejects it')` | `getErrors(doc)` length 1, `code === 'parameter_type'`, `message` matches `/Did you mean: .*easeInOutCubic/` and (FR-005: names the parameter and the operation, lists the allowed values) `toContain('easing')`, `toContain('animateParameter')`, `toContain('easeInOutExpo')` (in the allowed list, not a did-you-mean candidate); the `insertionType` case also `toContain('insertionType')`, `toContain('setElementContent')`, `toContain('prepend')`; compile: `await expect(Effect.runPromise(compile(src))).rejects` with message matching the same regex. All calls in `at 0s..1s [ … ]` after an `on enter` that declares `t` (no FR-010 / FR-015 noise). |
| SC-003 (CLI) | `cli/src/__tests__/frame-parameters-fixture.spec.ts` | `describe('the built CLI')` (`beforeAll(requireFreshBundle)`), `it('bad-easing: one parameter_type, no eligius-E120')` | `spawn(process.execPath, [BIN, 'check', bad-easing.eligian, '--format', 'json'])`, parse stdout, codes `['parameter_type']`. `check:examples` is the gate run (SC-014). |
| FR-007, FR-008 / SC-004 | `language/src/__tests__/frame-parameter-validation.spec.ts` | `describe('PinnedLabelController anchor')`: `it.each` accepted anchors, `it.each` rejected anchors, `it('a reference as the whole argument')`, `it('[0, z] with an action parameter')`, `it('[0, @c] with const c = 4')`, `it('[0, @n] with const n = "a": error at the element')`, `it('[0, @nope]: no error from this check')` (the `@` forms per spec amendment A-2), `it('[0, @@x]')`, `it('missing anchor: only missing_required_parameter')` | count of diagnostics with `data.code === 'invalid-pinned-label-anchor'`; for `@n` the diagnostic range equals the element's CST range and (FR-007: names the constant and the kind of value it holds) `expect(diag.message).toContain("'n'")` (the quoted name, not the letter) and `toContain('string')`; each rejected-anchor case's message `toContain('non-empty array of numbers')` and `toContain('non-empty string')` (FR-007: names both accepted forms). The program has a `locales` import with `iss.title` (registry set up as `controller-validation.spec.ts:279–287`). |
| FR-009 / SC-005 | `language/src/__tests__/controller-validation.spec.ts` (new `describe('PinnedLabelController translationKey (spec 060 FR-009)')`) | `it('unknown key: unknown_label_id with did-you-mean')`, `it('known key: none')` | as the existing T015 tests; the bodies at `:259` and `:302` are not edited (`git diff` check in compliance). |
| FR-010–FR-012 / SC-006 | `frame-parameter-validation.spec.ts`, `describe('animateParameter placement')` | `it.each` over the 7 error places, the 9 accepted places, the 4 end-list warnings, `on leave`, `on enter`, nested `for` / `if` / `with` in each warning owner; `it('default-deny: an unknown owner is an error')` | per case: exactly one diagnostic of the expected code, `getErrors` empty for warning cases, no `animate-parameter-placement` for warning cases. **Messages (SC-006, FR-010, FR-012, US1 scenario 3):** every `animate-parameter-in-end` case (the 4 end lists, `on leave`, and their nested `for` / `if` / `with` variants) `expect(diag.message).toContain('setParameter')`; every `animate-parameter-open-range` case `toMatch(/whole timeline/)` and (FR-012: without a finite duration the value stays at `from`) `toMatch(/stays at 'from'/)`; every `animate-parameter-placement` case `toMatch(/only works in the start operations of a timeline action/)` and `toMatch(/start block of an at event/)`; the action-body cases (local, nested `for` / `if`, library `private`, and a dedicated `it('an action that a timed event calls')`: `action a() [ animateParameter(…) ]` plus `at 0s..1s [ a() ]`, one error at the call inside `a`) additionally `toMatch(/action of its own/)` and `toContain('requestAction')`. Library case via `setupDocuments` (`private action` in a `library`). Default-deny: `animateParameterPlacement({ $type: 'OperationCall', $containerProperty: 'operations', $container: { $type: 'InitBlock' } } as unknown as AstNode)` → `'other'`. |
| FR-013–FR-017, FR-029 / SC-007 | `frame-parameter-validation.spec.ts`, `describe('parameter targets')`; completion cases in `constant-list-completion.spec.ts` `describe('target completion')` | the ten SC-007 bullets, one `it` each, plus `it('animateParameter argument 0 offers the same targets')` and `it('a non-literal argument 0 gives no warning')` (FR-016 second bullet: `action f(name) [ setParameter(name, "frame", 0) ]` in a program whose target set is closed, declaring only `intro`: 0 `unknown-parameter-target`) | completion at `setParameter(|` and at `animateParameter(|` (A-4): the items with `detail === 'parameter target'` have labels exactly `['globe', 'intro']` (`toEqual`, order included) and are the first two items of the list, the rest being the default items, where `intro` is declared **twice** (a `LottieController` with target `intro` in the program's `on enter` and a second one in a `private` action of the imported library) and `globe` once (a `CanvasController`), so a missing dedup or sort fails; warnings via `getWarnings` filtered by code; the `"intr"` warning's message `toMatch(/Did you mean: intro/)`, `toContain("'intro'")` (the declared list) and (FR-015: ends with the reason) `toMatch(/host may register/)`; the never-called-`Confetti` case's warning also `toMatch(/host may register/)`; cache: `setupDocuments` program + library, then rebuild the library document without the declaration (`DocumentBuilder.update([libUri], [])` after rewriting it with `ctx.parse(newContent, { documentUri })`), revalidate the program, warning appears; transitive private case `program → A → B`; host case: `extensions "./host.ts" { controller Confetti(count: number) }` + `addController("Confetti", 3)` in the program and, separately, in a library private action. |
| FR-030 / SC-018 | `language/src/__tests__/label-id-completion.spec.ts` | `it('LabelController: unchanged (snapshot)')` (**written and committed to the working tree first**, run green against the old code), `it('PinnedLabelController translationKey')`, `it('…unterminated "iss.')` (two sources: the call at the **end of the file**, so the lexer drops the `"` and `detectContext` gives no controller context (C-10), and the call followed by more program text containing a `"`), `it('PinnedLabelController target: no label ids')`, `it('a non-labelId param: none')` | `toMatchInlineSnapshot` of `items.map(({ label, insertText, detail, kind, sortText }) => …)` for `LabelController`; for `PinnedLabelController` (terminated and both unterminated sources) the labels equal `['iss.body', 'iss.title']` sorted (`toEqual` on the sorted labels) and every `insertText` is the bare ID (`LabelController`'s quote handling); the target case: no item whose `detail` starts with `Label:` and none with `detail === 'parameter target'`. |
| FR-025 / SC-013b | `language/src/__tests__/diagnostic-code-registry.spec.ts` | existing tests | `NEW_CODES` (`:41`) gets the five codes under `// validator`. |
| FR-018 / SC-008b | `cli/src/__tests__/canvas-contexts.spec.ts` | `describe('canvas context stand-ins')`: `it('one fake per (canvas, type)')`, `it('other types: null')`, `it('2d members')`, `it('webgl / webgl2 lose and restore')`, `it('writes nothing')`, `it('jsdom reports nothing')`; `describe('foreign AbortSignal')`: `it('a Node signal is accepted and removes the listener on abort')`; `describe('registrations order')`: `it('the test-only controller wins over the host module's')` | `const window = await smokeWindow()`; `toBe` identity; `vi.spyOn(console, 'error' | 'warn' | 'log')`, `vi.spyOn(process.stdout, 'write')`, `vi.spyOn(process.stderr, 'write')` → `not.toHaveBeenCalled()`; `jsdomMessages` length before/after. Registration order: a host fixture `__fixtures__/frame-parameters/host/{main.eligian, host.ts}` declaring `controller X()`; the test-only `X` records `attach`. |
| FR-019 / SC-008 | `cli/src/__tests__/smoke-canvas.spec.ts` | `describe('CanvasController under smoke')`: `it('attaches; setup gets a 2D context on canvas.eligius-canvas')`, `it('fails without the stand-in (control)')` | temp dir program (pattern of `smoke.spec.ts:45–98`), `compileFile(file)` (`cli/src/compile-file.ts`), `smokeConfig(config, map, { registrations: { renderers: { Test2D } } })`; `problems` `[]`; `setup` called once, `ctx.context !== null`, `ctx.canvas.classList.contains('eligius-canvas')`; control: `vi.spyOn(window.HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)` → one problem `smoke-engine-error` whose message contains `could not create a '2d' context` (`ef.mjs:9085`), `mockRestore()` after. |
| FR-020 / SC-009 | `smoke-canvas.spec.ts`, `describe('teardown')`, with `vi.mock('../smoke/teardown.js', async importOriginal => { const real = await importOriginal<typeof import('../smoke/teardown.js')>(); return { ...real, isTeardownReport: vi.fn(real.isTeardownReport) }; })` | `it('(a) a detach from another action during setup is not a problem')`, `it('(b) control: with the filter off it is reported')`, `it.each(routes)('(c) route %s')`, `it('(d) a setup that never settles is smoke-step-timeout')` | (a) the C-4 two-action program (SC-009(a) as amended by A-1), renderer `SlowSetup` whose `setup` resolves on `context.signal` abort and sets a flag; after `await smokeConfig(...)`: flag `true`, `vi.mocked(isTeardownReport).mock.results` contains a `{ type: 'return', value: true }` whose call arg contains `detached before renderer setup finished`, no such problem, no `smoke-step-timeout`. (b) `vi.mocked(isTeardownReport).mockReturnValue(false)` → exactly one `smoke-engine-error` with the message. (c) engine route = (a); console route: a renderer whose `setup` calls `console.error(TEARDOWN_MESSAGE)` → no `smoke-console-error`, control text `CanvasController: could not create a '2d' context …` → one; unhandled route: in `setup`, call the listener captureRuntime registered, `const listeners = process.listeners('unhandledRejection'); listeners[listeners.length - 1](new Error(TEARDOWN_MESSAGE), Promise.resolve())` (no real unhandled rejection, which Vitest would count) → no problem; control → `smoke-unhandled-rejection`; step route: `vi.spyOn(EligiusEngine.prototype, 'seek').mockRejectedValueOnce(new Error(TEARDOWN_MESSAGE))` (`EligiusEngine` from `await loadEligius()`; `seek` at `ef.mjs:13509`) → no problem and `timelines[0].boundaries` equals `boundaries(timeline).length` (the run went on); control message → `smoke-run-failed`. (d) `stepTimeoutMs: 200`, `setup` returns `new Promise(() => {})` in `on enter` → exactly one `smoke-step-timeout`. |
| FR-021 / SC-010 | `extension/media/__tests__/preview-messages.spec.ts` | `it('pause posts the exact position at once')`, `it('timelineComplete posts the position at once')` | the fake engine (`:43–70`) gets `position` from `h.engineState` (`:28`, spread at `:48`; the hoisted literal gains `position: 0` so `typecheck:tests` accepts the assignment); set `h.engineState.position = 3.1234` before `initialize()`. `const playheads = () => h.posted.filter(m => m.type === 'playhead')`. Fire `seekComplete(0)` (posts at once with its argument, `preview.ts:213–216`, so the last post is `0`, never the asserted value), then `time(3.1234)` and record `n = playheads().length` (control: `n` equals the count right after `seekComplete`, the throttled `time` posted nothing), then fire `pause` → `playheads().length === n + 1` and `playheads()[n].payload.position === 3.1234` (the fake engine's `position`, not rounded). Second case: `h.engineState.position = 60`, `seekComplete(0)`, `time(60)` (control count), `timelineComplete` → exactly one new post, `position === 60`. Without the FR-021 listeners both `n + 1` assertions fail. |
| FR-022 / SC-011 | `extension/media/__tests__/playhead.spec.ts` | `it('keeps an exact paused position')` | `capturePlayhead({ position: 2.347, playState: 'paused', … })` → `{ position: 2.347, playing: false }`; `restorePlayhead` seeks with `2.347`. Audit findings → `compliance.md`. Existing `smoke-determinism.spec.ts`, `smoke-media.spec.ts` unchanged. |
| FR-027 / SC-012 | `cli/src/__tests__/frame-parameters-fixture.spec.ts` + fixture `cli/src/__tests__/__fixtures__/frame-parameters/{main.eligian, layout.html, styles.css, intro.json, bad-easing.eligian}` | `it('compiles to the H2 data')`, `it('smokes clean, also with determinism (H7)')`, `describe('the built CLI')`: `it('check --max-warnings 0 exits 0')`, `it('compile writes the config')`, `it('smoke --determinism: every timeline ok')` | `compileFile` → find one `animateParameter` and two `addControllerToElement` (`toEqual`); `smokeFile(fixture, { format: 'json', strict: false, cwd, determinism })` → `problems` `[]` (no `already registered`); spawned bin exit codes 0 and `/timeline '.*': \d+ positions ok/`. Fixture per C-1. |
| FR-023–FR-025 / SC-013 | existing `mcp-knowledge.spec.ts`, `mcp-operations.spec.ts`, `agents.spec.ts` | unchanged tests, except `describe('Lottie D-L3')` (C-9) | after `pnpm -C packages/cli build`; the `grep -c` checks of SC-013 run in compliance. |
| FR-031 / SC-019 (C-9, amendment A-3) | `cli/src/__tests__/mcp-knowledge.spec.ts`, `describe('Lottie D-L3')` (`:1461–1492`) | `it('the LottieController overlay and the README state the corrected D-L3 (spec 060 FR-031)')` (the existing `it` renamed), phrases changed first (fails against the old overlay / README, then passes after module 15's edit) | both texts contain the new `D_L3_PHRASES` (module 15) and neither contains `no canvas`; `status: constrained` and the probe's `loadJson` → attach order still asserted. The behaviour claim itself is backed by SC-012's clean smoke of the inline-data fixture. |
| FR-026 / SC-016, FR-028 / SC-017 | none (compliance greps + `git diff`) | | |

## Build integration

- **package.json**: no script, dependency, `exports` or `files` change in any package. `packages/cli/esbuild.mjs` unchanged: the new smoke modules are workspace source bundled into `dist/cli.mjs`; jsdom and eligius stay external as today (`package-bin.spec.ts` keeps passing).
- **MCP start path**: `canvas-contexts.ts` and `teardown.ts` are **reachable from `eligian mcp`'s static module graph**: `main.ts:626` loads `./mcp/server.js`, `server.ts:37` statically imports `./tools/smoke.js`, which imports `../diagnostics.js`, and `mcp/diagnostics.ts:23` value-imports `SMOKE_CODES` from `../smoke/smoke-runner.js`; `smoke-runner.ts:38` imports `./dom-environment.js`. `esbuild.mjs` builds one bundle, so both modules are evaluated when the server starts (the engine itself runs only in the spawned child, `mcp/tools/smoke.ts:3–4`). The invariant that protects MCP start-up and stdout is therefore: **`canvas-contexts.ts` and `teardown.ts` have no top-level side effects (declarations only; the prototype patches run inside `installCanvasContexts` / `adoptForeignAbortSignals`, called from `smokeWindow()`), no value import of `jsdom` (`dom-environment.ts:8` keeps `import type { JSDOM }`; the window is a parameter), and no `console.*` / `process.std*` write at module evaluation.** A review step checks this in the last group (Grep for `^import .* from 'jsdom'` without `type`, and for top-level statements other than declarations).
- **CHANGELOG**: module 16. No new README, LANGUAGE_SPEC or AGENTS.md section (phase 5); the only README edit is the D-L3 correction at `packages/cli/README.md:406–411` (C-9).
- **Gates** (SC-014, AGENTS.md checklist): per task group `pnpm typecheck` and scoped vitest (`pnpm -C packages/language exec vitest run <files>`, `pnpm -C packages/cli exec vitest run <files>`, `pnpm -C packages/extension exec vitest run <files>`); `pnpm check`. Last group: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, `pnpm run ci`, `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `pnpm effect:check`, `pnpm -C packages/language run test:coverage:ci`, and the three SC-012 CLI commands from the repo root.

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Completion on unterminated strings** (C-10). | `findActiveCall` + `endsInOpenString` instead of the quote test of `detectControllerContext` and `isOffsetInStringLiteral`; the end-of-file sources are test cases (SC-002, SC-018, module 2 row). Known limit `"iss.title|` at end of file recorded in C-10. |
| **FR-005 turns existing literals into errors** (examples, tests, the tour). | Every example literal already passes Eligius' E120 in `check:examples` (R-1); the gate runs it. Language tests that pass an invalid constant literal by accident fail loudly in `pnpm test`; fix the test literal, never the check. |
| **Langium singleton concurrency** (MCP `eligian_check` calls, editor + check). | All new code is a pure read of AST + metadata. The target set is cached in a `WorkspaceCache` (cleared on every document change), never mutated after creation. |
| **Stale target warnings before a library loads.** | Same behaviour as imported-action resolution today (spec edge case): the warning disappears on the revalidation after the library is loaded. |
| **jsdom global pollution** (the shared smoke window lives for the whole smoke process: `eligian smoke`, or the `eligian_smoke` child). | The canvas fakes and the signal shim patch only the jsdom window's prototypes, and only when `smokeWindow()` creates the window; Node's `AbortController` / `fetch` are untouched (C-2). The MCP server process evaluates the modules but never creates the window (Build integration, MCP start path). `vi.spyOn` on the shared prototype in SC-008's control is restored in `finally`. |
| **The 2D fake breaks a library that reads a property it does not have.** | Explicit 2D member list with HTML defaults (module 10) instead of a catch-all proxy (a proxy would turn unset properties into functions); lottie-web load measured (C-3). |
| **stdout pollution** (`--format ndjson`, MCP frames). | Stand-ins and the shim write nothing; SC-008b spies on `process.stdout.write` / `process.stderr.write`. Filtered teardown reports are dropped, not logged. |
| **Startup time.** | The two new modules join the `eligian mcp` static graph (Build integration) but are declarations only, with no new external import; the stand-ins install once per smoke process with the window. |
| **Served docs contradict the CHANGELOG** (D-L3, C-9). | FR-031 (A-3) makes the correction a requirement; module 15 corrects `LottieController.md` and the README in the same phase; the D-L3 test asserts the new phrases and the absence of `no canvas`. |
| **Windows paths.** | No new path handling; library resolution reuses the scope provider's resolver. The fixture's `./intro.json` is a URL. Spawned-bin tests use `process.execPath` and `path.join`. |
| **Coverage thresholds (language).** | Every new branch has a test (anchor kinds, every placement owner row, open / closed target sets, the label loop, both completion kinds); run `test:coverage:ci` in the last group. |
| **Vitest flags real unhandled rejections.** | SC-009(c)'s unhandled route invokes the captured listener directly instead of creating an unhandled rejection. |
| **SC-009(a) as written times out** (C-4). | Two-action program; spec amendment A-1 is a gate before tasks.md (open question 1), so compliance judges the amended text. |
| **lottie-web loading changes in a later Eligius / lottie-web.** | SC-012's in-process smoke of the exit fixture fails loudly if the stand-in no longer suffices. |

## Suggested task groups (for tasks.md)

1. **Setup**: D6 amendment note in the roadmap (FR-028); `findActiveCall` gains `argumentStart` and `endsInOpenString` (module 2, with unit cases for the C-10 sources); the five codes in `codes.ts` + `NEW_CODES` + five overlay stubs (keeps the registry and overlay tests green from the start).
2. **Positional orders** [P]: `frame-parameters-positional.spec.ts` (tests only; production code only if one fails).
3. **Constant lists**: tests SC-003 → `parameter-types.ts`; tests SC-002 → `argument-value-completion.ts` (constant part) + provider hook.
4. **Labels** [P with 3]: SC-018 snapshot first → FR-030 handler change; SC-005 → FR-009 validator change.
5. **Targets**: `parameter-targets.ts` + scope provider method + SC-007 tests → `checkParameterTarget` + target completion.
6. **Placement and anchor**: classifier + SC-006 → `checkAnimateParameterPlacement`; SC-004 → `checkPinnedLabelAnchor`; registration.
7. **Smoke runtime** [P with 3–6]: `canvas-contexts.ts` + `adoptForeignAbortSignals` + SC-008b; `teardown.ts`, registrations seam, routes + SC-008 / SC-009.
8. **Preview** [P]: FR-021 + SC-010, SC-011.
9. **Exit fixture**: fixture (C-1) + `frame-parameters-fixture.spec.ts` (SC-003 CLI, SC-012).
10. **Knowledge and CHANGELOG**: overlay bodies, `parameter_type.md`, `setParameter.md` / `animateParameter.md` (pitfalls only; probes unchanged); the D-L3 correction (C-9, FR-031 / SC-019): `D_L3_PHRASES` test change first, then `LottieController.md` card + pitfall and `packages/cli/README.md:406–411`; CHANGELOG `### Added` (wording per module 16).
11. **Final gates**: SC-014, SC-015, SC-012 CLI commands, `compliance.md` with the FR-022 audit.

## Open questions

1. **SC-009(a)'s program** (C-4) — **blocking, must be answered by the user before tasks.md**: apply amendment A-1 (the two-action program, recommended: it exercises a real runner step) or A-1′ (the `engine.destroy()`-from-`setup` run, adopted explicitly)? Either way spec.md is amended before tasks.md; keeping the current text is not an option, because its program times out (C-4).
2. **The exit fixture's Lottie data** (C-1): accept `setOperationData({ json: … })` in the fixture, or should Phase 1 also let `eligian smoke` serve relative `loadJson` URLs from the program directory (the idiomatic `loadJson` + `LottieController` form; new scope, not in the roadmap)?

## Review notes

- Plan review round 1 (2026-12-20, five issues; none rejected).
  - Major, module 8 / SC-018 unterminated label-ID completion: applied. Module 8 no longer depends on `detectControllerContext`'s quote test; it reads the controller name from `args[0]` and the parameter from `controllerMetadata(name, call)?.parameters[index - 1]`, and the unterminated case goes through that AST path. Deviation from the suggested resolution, backed by C-10's probes: `argumentIndexAt` returns 4, not 3, for `…, [0, 0, 1], "iss.|` at the end of a file (the recovered arg is `iss`; the `.` lies between its end and the cursor), and `isOffsetInStringLiteral` returns `false` on an unclosed string (`utils/string-utils.ts:59`), so either would make SC-018 fail. The index comes from the existing `findActiveCall` (signature help; measured 3), the string state from `endsInOpenString` on the active argument (module 2). Module 3 uses the same pair, which also gives the bare insert text in FR-004's unterminated string. `argumentIndexAt` stays private.
  - Minor, C-9 without FR / SC: applied as amendment A-3 (FR-031, SC-019, the FR-026 list, a spec.md Review notes entry on the change to spec 058's SC-017(2) test).
  - Minor, FR-003 vs FR-014 at argument 0: applied by merging (module 3: target items ahead of `super.getCompletion`'s items, `sortText` `!nnn`), with amendment A-4 so FR-014 / SC-007 say so, and the test `it('target items join the default list')`.
  - Minor, SC-010 assertion satisfiable without FR-021: applied (count-based; `seekComplete(0)` first; exactly one new post asserted for `pause` and for `timelineComplete`).
  - Minor, message assertions: applied (SC-003 `easing` / `animateParameter` / `easeInOutExpo`; SC-004 `"'n'"` and `string`; SC-006 `/stays at 'from'/`; SC-007 `/host may register/`; `it('a non-literal argument 0 gives no warning')`).

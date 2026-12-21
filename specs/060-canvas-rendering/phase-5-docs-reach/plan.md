# Implementation Plan: canvas rendering, Phase 5: documentation and reach

**Branch**: `chore/eligius-4.4.0` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/060-canvas-rendering/phase-5-docs-reach/spec.md` (reviewed; Q1–Q7 clarified 2026-12-21), roadmap §1 (success criterion), §2 (knowledge budgets, `roadmap.md:33-38`), §3 (D1–D7, D6 amendment), §4 phase 5 (`roadmap.md:121-127`), §6 ("MCP knowledge budgets"); the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md` H8 and "Things to keep in mind".

Every claim about existing code below was checked on 2026-12-21 with typegraph (`ts_module_exports`, `ts_navigate_to`, `ts_type_info`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/<pkg>/src/` unless they start with `packages/`, `examples/`, `evals/`, `node_modules/` or a repo-root file name. Eligius behaviour is cited from the installed package (eligius **4.4.1**): `node_modules/eligius/README.md` ("Declarative frame parameters" `:630`, "Canvas rendering" `:746`, "The renderer contract" `:750-771`, "`CanvasController` properties" `:789`, "Layout" `:803`, "Attach canvases in init actions" `:845`, "Labels pinned to 3D points" `:945`, "Placement" `:993`, "Shaders as templates" `:1004`) and `dist/index.d.mts:1113` (`IRenderer`, `IRendererContext`, `TProjectionAnchor`, `IProjectedPoint` are exported). `../eligius/src` was not read and is never imported.

## Summary

Phase 5 is documentation and reach. It adds **no language, compiler or runtime code**. The only TypeScript changes are four small edits the spec allows (non-goals, `spec.md:40`):

1. `agentsMdBlock` writes the index one line per kind (FR-013), which frees about 2,300 bytes of the 8,192-byte AGENTS.md block (measured below), so the four new chunks fit.
2. `NEW_PRESENTATION.text` gains a host-module step (FR-014), with three doc ids added to `DOC`.
3. The brief tree's H4 `docs` gains two ids (FR-012); no question is added.
4. The eval assertion `source.extensions` gains an optional `renderers` key (FR-019).

Everything else is text and data. The text is LANGUAGE_SPEC §§2.4, 3.2.2, 3.2.5, the new 3.2.6, 3.5 (one cross-reference), 8.1.1, the new 8.1.2 and 8.1.3, the grammar summary, the header and Appendix C, plus four curriculum chunks, four edited chunks, the READMEs, CHANGELOG and AGENTS.md. The data is a probe shader file, the probe snapshots, two snippets, the eval case `canvas-labels` (case, scenario, brief fixture, reference solution), and two tour beats with the eleven-controller correction. New tests check each deliverable.

Five plan-stage findings need spec amendments **before tasks.md** (C-1 → A-1, C-2 → A-2, C-3 → A-3, C-4 → A-4, C-5 → A-5). The other readings change no FR or SC text.

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Effect v4 (`Schema` in `mcp/evals/assert.ts`; `McpServer.prompt` layers in `mcp/prompts.ts`), Langium 4.4.2 (only through the existing `createTestContext().parse`), `eligius@4.4.1` (types only, in the tour's and the solution's host modules, all erased by esbuild), Vitest, jsdom (the tour beat-map test already uses it), Biome. No new dependency.
**Storage**: no new runtime storage. New committed data: four curriculum chunks, `probe-assets/probe.frag`, about five probe snapshots, the eval case files, the reference solution, the tour files, one smoke scenario fixture, and the updated goldens (C-3, C-4).
**Testing**: Vitest per package. The language package reads `LANGUAGE_SPEC.md` from disk, parses fragments with `createTestContext().parse`, and checks complete programs with `checkFiles` and compiles them with `compileWithMap`. The CLI uses the generated docs (`generateKnowledge({ outDir })`), `loadKnowledge` and `searchIndex`, the solutions harness (`runGateSteps`), and a spawned real entry (`node packages/cli/bin/cli.js`) after `pnpm -C packages/cli build` (`requireFreshBundle`, `__tests__/fresh-bundle.ts`).
**Target platform**: Windows (local gate) and Linux (CI). Affected surfaces: the CLI (`eligian init`), `eligian mcp` (docs, prompts), the VS Code extension (snippets only), the eval harness (local only).
**Effect**: touched Effect code is `mcp/prompts.ts` (a template string and the `DOC` record; the `newPresentationPrompt` layer is unchanged) and `mcp/evals/assert.ts` (one `Schema` struct field, one evaluator branch). No new service, layer, error type or `Effect.gen`. `pnpm effect:check:cli` must stay at 0 / 0; `pnpm effect:check:language` is run in the final gate only (no language source change).
**Constraints**: stdout of `eligian mcp` stays protocol frames only (no code on the MCP start path changes beyond a string and a record). The AGENTS.md block must stay ≤ 8192 bytes. The prompt text must stay ≤ 4096 characters. Curriculum bodies must be 300–1500 words and cards ≤ 120 words. Language coverage (lines 79.8 / functions 80 / branches 69.9) must not drop; this phase adds only tests there.

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | No new module in any package's `src` except tests. The index format reuses the existing `namesOf` (`mcp/instructions.ts:183-189`) and the per-kind line form operations and examples already use (`:213-215`). The `renderers` check reuses the `source.extensions` block regex (`mcp/evals/assert.ts:1176-1194`). The LANGUAGE_SPEC tests reuse `checkFiles`, `compileWithMap`, `createTestContext` and `normaliseIds`. |
| II / V / XX / XXV Testing, TDD | Each FR has a failing-first case (Test plan). The `specs/TESTING_GUIDE.md` templates apply. The complete-program LANGUAGE_SPEC checks get their own spec file (CSS validation, AGENTS.md "Testing"). |
| III / XVII Effect | Only data edits in existing Effect modules; `effect:check:cli` in the gates. |
| IV Clear errors | The `renderers` failure detail names the module and the missing renderer (`extensions "./host.ts" declares no renderer Globe`, SC-013). |
| XII No premature docs | This is the documentation phase the earlier phases deferred to (`phase-3-host-renderers/plan.md:42`, `phase-4-shaders/plan.md:43`). Each chunk is bounded by the existing word caps. |
| XIV Windows paths | The tests build paths with `path.join` / `path.resolve` and normalise `\r\n` before slicing Markdown. Template names in the docs are POSIX (`shader/globe.frag`), as the compiler writes them on both systems (phase 4 FR-005). |
| XV Eligius research | Behaviour is cited from the installed README and `dist/*.d.mts` only. |
| XXII Sed safety | All edits are string matches; no line-number `sed`. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 SC-008's search cases need generated docs, and `mcp-search.spec.ts` has none.** `mcp-search.spec.ts` works on the `docs-mini` fixture and on in-memory indexes (`:15-54`). It never runs the generator, so the four new chunk ids do not exist there. `mcp-docs.spec.ts` already generates the real docs into a temp dir and loads them (`beforeAll`, `:56-62`: `generateKnowledge({ outDir: docsRoot })`, `loadKnowledge(docsRoot)`, `index`), and it already calls `handle` for `eligian_docs` (`:15`, `:49`). Putting the four `searchIndex` cases and the `ids: ["map-canvas-rendering"], detail: true` case there costs no extra generator run, where `mcp-search.spec.ts` would need a second one with a 300 s timeout. **Amendment A-1** (below).
- **C-2 Some edited files are missing from the "New components" table, and SC-022 measures that table.** SC-022 requires `git diff --name-only 1b52140 -- packages/{extension,language,cli}/src` to list only files the table names. These files change but are not named:
  - the four existing curriculum chunks of FR-012 (`mcp/knowledge/curriculum/{map-imports-and-assets,what-is-eligian,assets-and-host-modules,host-modules-contract}.md`);
  - `mcp/brief/tree.ts` (H4 `docs`, FR-012);
  - `mcp-docs.spec.ts` (C-1);
  - `__tests__/init.spec.ts` (SC-012's real-entry case, C-9);
  - `brief-tree.spec.ts`, which gains two `DOCS` rows (C-8). The table calls it "unchanged code".

  Two goldens are also missing (C-3, C-4). **Amendment A-2.**
- **C-3 The tour baseline cannot be re-captured with its script.** `capture-tour-baseline.ts` refuses unless `git diff --quiet 5e47ea9 -- packages/cli/src` exits 0 (`scripts/capture-tour-baseline.ts:34`, `:127-135`). That fails on today's tree. The tour canvas changes the compared values of `compile.json`: the Engine Reach `duration` 73 → 89 and its `timelineActions` count, `initActions` 0 → 1, the operation counts, the `controllers` list and `chars`. `mcp-brief-additions.spec.ts` "the tour unchanged" deep-equals them (`:331-346`). Phase 2 hit the same problem and edited the fixture by hand (`42f9de1`, `chars` 629999 → 630134). Reading: the fixture files whose comparison fails are updated to the values the spec reports. The values are normalised the same way, since the spec applies `normalizeBaseline` to its own results (`:344`), and `structuredContent` and the `raw` text are edited together. **Amendment A-3**: SC-017's "re-captured with `packages/cli/scripts/capture-tour-baseline.ts` only if its compared values change" becomes "updated to the values `mcp-brief-additions.spec.ts` reports for the changed tour (the capture script refuses on a tree past `5e47ea9`, `capture-tour-baseline.ts:127-135`), as phase 2 did in `42f9de1`". `compile.json` is added to the New components table.
- **C-4 A second tour golden in the language package.** `compiler/__tests__/origin.spec.ts` "config baseline" compiles every program that has a committed `configs-before/<path>.json` and compares the text (`:160-171`). One of those is `compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json` (phase 2 updated it, `42f9de1`). The tour canvas changes the compiled config, so that file is rewritten. It must be only that file: `config-baseline.ts --write` rewrites the whole directory (`:79-115`) and would add a new golden for `examples/canvas-globe/main.eligian`, which has none today (`configs-before/` holds `demo.eligian.json`, `eligian-tour/`, `libraries/`). The rewrite therefore goes through `compileForBaseline(file)` (`config-baseline.ts:36-44`, `(file: string) => Promise<string | undefined>`) for the tour alone, from a scratchpad `tsx` script that is not committed. **Amendment A-4**: SC-017's list gains `origin.spec.ts` ("config baseline", the tour golden), and the New components table gains the golden.
- **C-5 SC-024's chips use short names.** The `#c5-fx-ctrl` chips read `DOMEventListener`, `Keyboard`, `Label`, … (`examples/eligian-tour/layout.html:595-599`), and so does beat 6's callout (`tour.eligian:810`). SC-024 asks the pane and the callout to "contain `CanvasController` and `PinnedLabelController`". Reading, with no FR change:
  - every chip gains `data-controller="<full name>"` (eleven of them);
  - the two new chips read `Canvas` and `PinnedLabel`, like their neighbours;
  - the callout keeps the nine short names and ends with `· new in 4.4: CanvasController · PinnedLabelController`.

  The chip test asserts both the count SC-024 names and the names: the chip count equals `CONTROLLERS.length`, and the sorted **array** of `data-controller` values equals `CONTROLLERS.map(c => c.name).sort()`. An array comparison, not a set, so a duplicated chip (12 chips, 11 distinct names) fails as well as a missing one, and a future Eligius controller still fails it. **Amendment A-5**: SC-024's "the effect pane has eleven chips (counted in `layout.html`)" gains "each with a `data-controller` attribute naming its controller; the sorted list of those names equals `CONTROLLERS`'s sorted names". The count assertion SC-024 already states is kept unchanged.
- **C-6 The renderer joins the existing `extensions` block, inside an `@mcp-example` marker.** A program has one `extensions` import (`LANGUAGE_SPEC.md:571`, "one extensions import per program"). The tour's block sits inside `// @mcp-example extensions-declaration … // @mcp-end` (`tour.eligian:41-46`). Adding `renderer Orbit` there changes the text of the generated example chunk `generated/examples/extensions-declaration.md`. FR-010's "the beats add no `@mcp-example` marker" still holds: no marker is added, and the example count (`tourMarkers() + starterMarkers()`, `mcp-knowledge.spec.ts:673`) does not change. Nothing snapshots that chunk (Grep: no test names `extensions-declaration`).
- **C-7 One effect panel serves both canvas beats.** The label must be a descendant of the `CanvasController`'s element (README "Placement" `:993-999`). So the canvas host and the label sit in one panel, `#c5-fx-canvas`, which beat 9 demos. Beat 10 demos it again. `tour-beat-map.spec.ts` gives a block the beat of its first reveal or demo (`:16-36`), so the panel's map entry is beat 9, and the two code blocks `#c5-code-canvas` (9) and `#c5-code-param` (10) are each beat's own entry, as FR-010 asks ("its own code block … its own entry in the beat map").
- **C-8 Pinning H4's docs.** `brief-tree.spec.ts` "every docs id is in the generated index.json" (`:567`) checks that the ids exist, not that H4 holds them. SC-009 says the spec "passes with H4's `docs` holding `map-canvas-rendering` and `map-pinned-labels`". The `DOCS` table of "docs and facts (FR-004)" (`:505-530`) gains `['H4', 'map-canvas-rendering']` and `['H4', 'map-pinned-labels']`, so the holding is asserted.
- **C-9 Where SC-012's real-entry case lives.** `runInit` returns `{ output: "Unknown template '<t>'. Use one of: <names>", exitCode: 2 }` for an unknown template (`cli/src/init.ts:55-62`). The case "`eligian init <tmp> --template canvas` exits non-zero" goes in `__tests__/init.spec.ts`, beside the other `init` cases, and asserts exit code 2 and the message `Unknown template 'canvas'`.
- **C-10 Probe snapshots are written locally, not in CI.** `toMatchFileSnapshot` writes a missing file on a local run. Under `CI=true`, Vitest refuses to write new snapshots and the test fails. The four new chunks' snapshots (`__tests__/__snapshots__/probes/<id>-<n>.json.snap`) are produced by a local run of `mcp-knowledge.spec.ts` and committed with the phase.
- **C-11 Search has no stemming.** `tokenize` lower-cases, splits on non-alphanumerics and on camelCase, and does nothing more (`mcp/knowledge/search.ts:24-31`). "renderers" does not match "renderer", and "labels" does not match "label". Also, a query word that is an operation name routes `operation/<name>` and then `operations-index` to the top (`:77-89`). So for `animateParameter easing`, `map-frame-parameters` can be **third** at best. The chunks therefore carry the exact query tokens in their title and `use_cases`. Titles and use cases are fixed in module 3; SC-008 asks only for a place among the first three.
- **C-12 The canvas-labels brief records tree version 2.** H4 is `since: 2` (`mcp/brief/tree.ts:777-779`). The engine's version gate leaves out every question with `since > brief.treeVersion` (`mcp/brief/engine.ts:586`, `:607`, `:737`), and the twelve existing fixtures say `- tree: 1` (Grep: no `tree: 2` under `evals/mcp/cases/*/brief.md`). The new fixture says `- tree: 2`, so H4 applies and is answered.
- **C-13 Every case assertion needs a coverage row.** `eval-cases.spec.ts` checks that removing any one assertion of any case leaves a coverage gap (`:561-571`). `COVERAGE` is a `Record<CaseId, …>` (`:166`), and `CaseId` comes from the literal `CASE_IDS` (`:107-123`). So `canvas-labels` joins `CASE_IDS`, and `COVERAGE['canvas-labels']` has one row per assertion. `tsc` forces the second once the first is in.
- **C-14 The §8.1.2 example tracks the example file.** FR-002 makes `examples/canvas-globe/main.eligian` (`:12-34`) the §8.1.2 example. The blocks test also asserts that the block equals that file from its first non-comment line (both normalised to `\n`). Without this, the two can drift apart while both stay valid. This adds to SC-006 and changes no FR.

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads FR and SC text verbatim, so the plan stage amends `spec.md` first. Each amendment is recorded in spec.md's "Review notes" with its C-number.

- **A-1 (SC-008, New components; C-1).** In SC-008, "In `packages/cli/src/__tests__/mcp-search.spec.ts` (added cases, `searchIndex(knowledge, query, 8)` over the generated docs …)" becomes "In `packages/cli/src/__tests__/mcp-docs.spec.ts` (added cases over the docs its `beforeAll` generates and loads, `mcp-docs.spec.ts:56-62`; `searchIndex(knowledge, query, 8)`, `mcp/knowledge/search.ts:89`)", and "(an `mcp-docs` case or the same file)" becomes "(a case in the same file, through `handle`)". In the "Tests (changed)" row, `mcp-search.spec.ts` becomes `mcp-docs.spec.ts`.
- **A-2 (New components; C-2).** The table gains these rows:
  - "Existing chunks (FR-012) | cli | `packages/cli/src/mcp/knowledge/curriculum/{map-imports-and-assets,what-is-eligian,assets-and-host-modules,host-modules-contract}.md` | text";
  - "Brief tree (FR-012) | cli | `packages/cli/src/mcp/brief/tree.ts` | H4 `docs` + two ids; no question, `TREE_VERSION` 2".

  The "Tests (changed)" row:
  - adds `init.spec.ts` (SC-012), `mcp-docs.spec.ts` (A-1), `origin.spec.ts` (unchanged code; its tour golden changes, A-4) and the goldens `__fixtures__/mcp/brief/tour-baseline/compile.json` and `language/src/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json`;
  - changes "`brief-tree.spec.ts` (unchanged code, new ids)" to "`brief-tree.spec.ts` (two `DOCS` rows for H4)".
- **A-3 (SC-017; C-3).** As in C-3.
- **A-4 (SC-017; C-4).** SC-017's list of tour-reading tests gains "`packages/language/src/compiler/__tests__/origin.spec.ts` "config baseline" (its committed tour config, rewritten for the tour alone through `compileForBaseline`, `config-baseline.ts:36-44`; no other golden added)".
- **A-5 (SC-024; C-5).** As in C-5.

## Project structure

### Documentation (this phase)

```text
specs/060-canvas-rendering/phase-5-docs-reach/
├── spec.md          # amended by A-1 … A-5 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage (SC-015's eval run `pending user`, R-6)
```

### Source, data and docs (touched or new)

```text
LANGUAGE_SPEC.md                                            # edit: §2.4, §3.2.2, §3.2.5, NEW §3.2.6, §3.5 (one sentence),
                                                            #       §8.1.1, NEW §8.1.2, NEW §8.1.3, grammar summary, header, App. C
README.md, CHANGELOG.md, AGENTS.md                          # edit (FR-016, FR-017)
examples/README.md                                          # edit: "## Canvas Globe" (FR-009)
examples/eligian-tour/{tour.eligian,host.js,layout.html,tour.css}         # edit (FR-010, FR-021)
examples/eligian-tour/storyboards/chapter-06-engine-reach.md              # edit (FR-010, FR-021)
evals/mcp/cases/canvas-labels.json, canvas-labels.scenario.json           # NEW (FR-019)
evals/mcp/cases/canvas-labels/brief.md                                    # NEW (FR-020, C-12)
packages/extension/snippets/eligian.json                    # edit: two snippets (FR-018)
packages/extension/README.md, packages/cli/README.md        # edit (FR-016, FR-018)

packages/language/src/
├── __tests__/language-spec-canvas.spec.ts                  # NEW (SC-001–SC-005, SC-006 fragments)
├── __tests__/language-spec-canvas-blocks.spec.ts           # NEW (SC-006 programs + JSON, C-14)
├── __tests__/__fixtures__/language-spec-canvas/            # NEW only if a block names a file canvas-globe lacks
├── completion/__tests__/timeline-events.spec.ts            # edit: SC-020 assertions
└── compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json  # rewritten (C-4)

packages/cli/src/
├── mcp/instructions.ts                                     # edit: agentsMdBlock index lines (FR-013)
├── mcp/prompts.ts                                          # edit: DOC + step 8 (FR-014)
├── mcp/brief/tree.ts                                       # edit: H4 docs (FR-012)
├── mcp/evals/assert.ts                                     # edit: source.extensions renderers (FR-019)
├── mcp/knowledge/curriculum/map-{canvas-rendering,pinned-labels,frame-parameters,shaders}.md   # NEW (FR-011)
├── mcp/knowledge/curriculum/{map-imports-and-assets,what-is-eligian,assets-and-host-modules,host-modules-contract}.md  # edit (FR-012)
├── mcp/knowledge/curriculum/probe-assets/probe.frag        # NEW (FR-011)
└── __tests__/
    ├── __snapshots__/probes/map-{canvas-rendering,pinned-labels,frame-parameters,shaders}-<n>.json.snap  # NEW (C-10)
    ├── __fixtures__/mcp-solutions/canvas-labels/{main.eligian,host.ts,layout.html,styles.css,STORYBOARD.md}  # NEW (FR-020)
    ├── __fixtures__/tour-canvas.scenario.json              # NEW (SC-016)
    ├── __fixtures__/mcp/brief/tour-baseline/compile.json   # updated (C-3)
    ├── tour-canvas.spec.ts                                 # NEW (SC-016, SC-024)
    └── agents, mcp-instructions, mcp-prompts, mcp-knowledge, mcp-docs, brief-tree, mcp-evals-assert,
        mcp-solutions-{1,harness}, mcp-solutions-brief, eval-cases, evals-harness, init .spec.ts  # edit
```

`packages/extension/src` and every `packages/*/src` source module not listed above are untouched (SC-022).

## Module design

### 1. AGENTS.md index: `cli/src/mcp/instructions.ts` (FR-013, SC-010)

Existing (typegraph `ts_module_exports`):
- `agentsMdBlock(index: readonly IndexEntry[]): string` (`:194`)
- `chunkFile(entry: Pick<IndexEntry, 'id' | 'kind'>): string` (`:168`)
- `MCP_PHASE = 4` (`:15`)
- local `namesOf(index, kind): string` (`:183-189`)
- local `BY_NAME` (`:180`)
- `NAMED_KIND_DIRS` (`:156-160`)

Today `listed` writes one `- <id>: <title> (<chunkFile>)` line per non-operation, non-example entry (`:195-197`). `IndexEntry.kind` is a `ChunkKind`: `'orientation' | 'mapping' | 'runtime' | 'workflow' | 'reference' | 'operation' | 'starter' | 'example'` (`mcp/knowledge/types.ts:7-15`).

Design (the signatures of the exports are unchanged):

```ts
/** The index line of each kind (spec 060 phase 5 FR-013): its label and its path pattern. */
type IndexLine = 'Curriculum' | 'Reference' | 'Starters' | 'Operations' | 'Examples';
const LINE_OF: Readonly<Record<ChunkKind, IndexLine>> = {
  orientation: 'Curriculum', mapping: 'Curriculum', runtime: 'Curriculum', workflow: 'Curriculum',
  reference: 'Reference', starter: 'Starters', operation: 'Operations', example: 'Examples',
};
/** In block order; the patterns are chunkFile's, with <id> / <name> for the listed name. */
const INDEX_LINES: readonly { readonly line: IndexLine; readonly pattern: string }[] = [
  { line: 'Curriculum', pattern: 'curriculum/<id>.md' },
  { line: 'Reference', pattern: 'generated/<id>.md' },
  { line: 'Starters', pattern: 'generated/starters/<name>.md' },
  { line: 'Operations', pattern: 'generated/operations/<name>.md; overview: operations-index' },
  { line: 'Examples', pattern: 'generated/examples/<id>.md' },
];
// namesOf generalised: (index, line: IndexLine) => the names (id after the first '/', or the whole id), index order, 'none' if empty
```

- The `Record<ChunkKind, IndexLine>` type makes a future `ChunkKind` fail `tsc` until it is given a line.
- The block becomes `…${DOCS_POINTER}\n\n` followed by one `${line} (${pattern}): ${names}` paragraph per `INDEX_LINES` entry, separated by blank lines.
- The `Operations (…)` and `Examples (…)` lines stay byte-identical to today's (`:213-215`), so the existing "every operation and example by name" test (`agents.spec.ts:559-569`) passes unchanged.
- `BY_NAME` and `listed` go. The JSDoc of `agentsMdBlock` (`:189-193`) is rewritten.

Size, measured on 2026-12-21 over the built `dist/docs/index.json` with the four new ids added:
- the 45 per-chunk lines take 3300 bytes today;
- the three new lines take 961 bytes;
- the block goes from 8186 to about **5850 bytes**, leaving about 2340 bytes.

Compliance records the real figure (SC-010).

Runs in process: the generator calls it to write `dist/docs/agents-block.md`, and `eligian agents setup` / `eligian init` read that file (`cli/src/agents.ts:265-266`, `cli/src/init.ts:31`). There is no stdout or stderr output. A user's existing block changes only when that block is rewritten (spec Edge cases "Stale caches").

### 2. Prompt step: `cli/src/mcp/prompts.ts` (FR-014, SC-011)

Existing:
- `NEW_PRESENTATION` (`:58`), typed `{ readonly name: "new-presentation"; …; readonly docIds: (…)[]; readonly tools: (…)[]; readonly text: (idea: string) => string }`;
- `docIds: Object.values(DOC)` (`:64`);
- `DOC` (`:29-35`): `interview`, `storyboard`, `decisions`, `project-layout`, `runtime-state-pitfalls`;
- `ADD_DOC` (`:84-87`), which picks `DOC.interview` and `DOC.storyboard` only, so `ADD_TO_PRESENTATION` does not change.

Edits:

```ts
const DOC = {
  …existing five…,
  hostModulesContract: 'host-modules-contract',
  mapCanvasRendering: 'map-canvas-rendering',
  mapPinnedLabels: 'map-pinned-labels',
} as const;
```

The new step 8 is inserted after step 7 (layout and CSS). Today's steps 8 to 14 become 9 to 15, and the header comment's "(fourteen steps)" (`:3`) becomes fifteen. Draft wording (≈ 330 characters; the text is about 2470 of the 4096 allowed):

> `8. If the brief lists custom code (H1 is not \`none\`), write the host module and its \`extensions\` block now, before the timelines that call it; read "${DOC.hostModulesContract}" with \`${TOOL.docs}\` first, and for a canvas also "${DOC.mapCanvasRendering}" and "${DOC.mapPinnedLabels}" (the renderer, the \`init\` block that attaches it, the pinned labels).`

No tool name is added, so `NEW_PRESENTATION.tools` is unchanged. The prompt is served over MCP as a protocol frame by the unchanged `newPresentationPrompt(ai)` layer (`:107`), so there is no stdout change.

### 3. Curriculum chunks (FR-011, FR-012, SC-007–SC-009)

The generator does not change: `curriculumChunks(curriculumDir)` reads every `*.md` at the top of `curriculum/` (`scripts/generate-knowledge.ts:276-305`), runs `spliceProbes` for ids where `runsProbes(id)` is true (`id.startsWith('map-')`, `:271`), and compiles each probe with `compileWithMap(source, { sourceUri: path.join(PROBE_ASSETS, \`probe-${label}-${index}.eligian\`) })` (`:231-244`; `PROBE_ASSETS` = `curriculum/probe-assets`, `:87`). A failing probe throws with the formatted reason (`:238-242`), so `generate:knowledge` and every CLI build fail on a broken probe.

Each probe declares `extensions "./host.ts" { renderer Globe }`. That compiles with no `host.ts` beside it: the extensions validator checks the path's form only, and the controller overlays' probes do exactly this today (`curriculum/controllers/CanvasController.md`, `PinnedLabelController.md`). Each probe uses `styles "./probe.css"` and `layout "./probe-layout.html"`. The layout's `#panel` contains `#box` (`probe-assets/probe-layout.html`), which gives a canvas element with a label inside it.

The frontmatter keys are `id`, `title`, `kind: mapping`, `use_cases`, `see` and `card` (card ≤ 120 words). The body is 300–1500 words. The search tokens follow C-11.

| id | title (search tokens it must carry) | `use_cases` (at least) | probe(s) | body sections |
|---|---|---|---|---|
| `map-canvas-rendering` | "Canvas rendering: a host renderer on a CanvasController" (`canvas`, `renderer`) | "canvas renderer", "draw a 2D or 3D scene on a canvas", "CanvasController" | `extensions … { renderer Globe }` + `init [ selectElement("#panel") addController("CanvasController", "Globe", "globe", { speed: 2 }) ]` + a timeline with `animateParameter` | declare and export (`renderers = { Globe }`); the `IRenderer` members (pointer to `host-modules-contract` for the full list); arguments (README `:789-797`); attach in `init` and why (README `:845-852`; `canvas-controller-in-timeline`); CSS size (README `:803`); `rendererOptions` → `context.options` (not sanitised); the untrusted-preview stand-in; what `eligian smoke` can and cannot see (fake contexts, nothing drawn; check in `eligian dev`) |
| `map-pinned-labels` | "Pinned labels: PinnedLabelController and anchors" (`pinned`, `label`) | "pinned label anchor", "pin a label to a 3D point", "label follows the canvas" | canvas in `#panel`, label `#box`, point anchor `[0, 0, 0]`; a second `addController("PinnedLabelController", "globe", "ISS")` (named anchor) | arguments; point vs named anchor (README `:963-992`); placement rule (`:993-999`): descendant, no positioned element in between, offsets in CSS margins; `translationKey` and `locales`; hidden when `project` returns false; `invalid-pinned-label-anchor`, `unknown_label_id` |
| `map-frame-parameters` | "Frame parameters: setParameter and animateParameter" (`animate`, `parameter`, `set`) | "animateParameter easing", "ramp a renderer parameter over a timeline", "setParameter once" | `at 0s..4s [ animateParameter("globe", "spin", 0, 1, "easeInOutSine") ]` and `setParameter("globe", "spin", 0)` in an `on enter` | the two calls (H2 order); the 13 easings; targets (`CanvasController`, `LottieController` `target`), `unknown-parameter-target`; D6 and amendment codes (`animate-parameter-placement`, `-in-end`, `-open-range`); frames are not in the DSL |
| `map-shaders` | "Shader imports: GLSL files as renderer templates" (`shader`, `template` via "template:" in body, `frag` via a use case) | "shader frag template", "import a .frag, .vert or .glsl file", "fragment shader in rendererOptions" | `import probeFrag from "./probe.frag"` + `addController("CanvasController", "Globe", "globe", { fragmentShader: @probeFrag })` in `init` | the `shader` asset type and `as shader`; `@name` → `"template:shader/<path>"`; only in `rendererOptions` (any depth); `shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`; templates in bundle / dev / smoke / preview; `<out>.templates.json`; `eligian_compile` `templates`; a misspelt literal is `eligius-E001` |

`see` lists as in FR-011. Every id in them exists today: `host-modules-contract`, `map-program-and-config`, `map-locales-and-languages`, `map-timeline-and-providers`, `map-imports-and-assets` (`mcp-knowledge.spec.ts:494-531`).

`probe-assets/probe.frag` is two lines of GLSL (`precision mediump float;` and `void main() { gl_FragColor = vec4(1.0); }`). The `map-shaders` probe's compiled JSON then contains `"template:shader/probe.frag"`. The path is relative to the probe's directory (phase 4 FR-005), so it is the same on both systems.

The FR-012 edits:
- `map-imports-and-assets.md`: in the table (`:22-30`), a row `import name from "./x.frag"` → "a shader: `@name` becomes `"template:shader/<path>"`, allowed only in a `CanvasController`'s `rendererOptions` (`map-shaders`)", and `/ as shader` in the `as …` row. At `:37`, "operations, controllers, functions and renderers (`map-canvas-rendering`)".
- `what-is-eligian.md:75`: "operations, controllers, functions and renderers", and a pointer to `map-canvas-rendering`.
- `assets-and-host-modules.md:58`: the same wording. The `- **Yes**:` line (`:60`) gains "a drawn or 3D scene on a canvas (a renderer); see `map-canvas-rendering`". The literal `(a renderer)`, closing parenthesis included, is what SC-009 and FR-012 ask for; the pointer follows it after a semicolon so it cannot break that string. Today the line has neither `canvas` nor a renderer (`curriculum/assets-and-host-modules.md:60`), so this edit alone satisfies the line check.
- `host-modules-contract.md` `## Renderers` (`:92-`): one closing line, "Read next: `map-canvas-rendering`, `map-pinned-labels`, `map-frame-parameters`, `map-shaders`."

`host-modules-contract.md` and `assets-and-host-modules.md` are `workflow` chunks. Their bodies stay within 300–1500 words; `mcp-knowledge.spec.ts:724-731` checks every curriculum body.

Effects on the generated docs:
- `index.json` gains four `mapping` entries. Its kinds go to `mapping: 15` (`FR_039_CHUNKS` counts, `mcp-knowledge.spec.ts:663-664`).
- The `controllers` reference chunk does not change; it is generated from metadata and overlays, not from the curriculum.
- The `brief-questions` reference chunk lists H4's new docs. No snapshot holds that chunk.

### 4. Brief tree: `cli/src/mcp/brief/tree.ts` (FR-012)

H4 (`:766-780`): `docs: ['host-modules-contract']` becomes `['host-modules-contract', 'map-canvas-rendering', 'map-pinned-labels']`. `TREE_VERSION` stays `2` (`:9`). Nothing else changes: `title`, `shape`, `needs`, `appliesWhen` and `since: 2` keep their values.

### 5. Eval assertion: `cli/src/mcp/evals/assert.ts` (FR-019, SC-013)

Existing:
- `PARAMETERS['source.extensions'] = { module: Str, operations: Schema.Array(Schema.Struct({ name: Str, params: opt(Str) })) }` (`:159-162`);
- `opt = Schema.optionalKey` (`:110`), `Strings = Schema.Array(Schema.String)` (`:108`);
- `STRICT = { onExcessProperty: 'error' }` (`:195`);
- `parseAssertions(json: unknown): { ok: true; assertions } | { ok: false; message }` (`:216`);
- the evaluator `'source.extensions': (ctx, a) => withSource(ctx, text => …)` (`:1176-1194`). It finds `\bextensions\s+"<module>"\s*\{([^}]*)\}` and returns `verdict(problems, 'extensions "<module>" declares every operation')`.

Edits:

```ts
'source.extensions': {
  module: Str,
  operations: Schema.Array(Schema.Struct({ name: Str, params: opt(Str) })),
  renderers: opt(Strings),
},
// evaluator, after the operation problems:
const renderers = strs(a, 'renderers') ?? [];   // strs: assert.ts:302, readonly string[] | undefined
const rendererProblems = renderers
  .filter(name => !new RegExp(`\\brenderer\\s+${escapeRegExp(name)}\\b`).test(block[1]))
  .map(name => `extensions "${module}" declares no renderer ${name}`);
return verdict([...problems, ...rendererProblems],
  renderers.length === 0
    ? `extensions "${module}" declares every operation`
    : `extensions "${module}" declares every operation and renderer`);
```

- The pass message without `renderers` is unchanged, so the existing cases (`mcp-evals-assert.spec.ts:918-955`) and their messages keep passing.
- `operations` stays required (FR-019).
- `strs` is the existing reader that `'interactions.keyboard'` uses (`assert.ts:948`); no new helper is added.
- The evaluation runs in the gate (`runGateSteps`, `mcp/evals/gate-steps.ts:117`) and in the harness, both in process. No stdout.

### 6. Eval case `canvas-labels` (FR-019, FR-020, SC-013–SC-015)

- **`evals/mcp/cases/canvas-labels.json`**, modelled on `host-module.json`:
  - `"id": "canvas-labels"`, `"entry": "main.eligian"`, `"model": "claude-sonnet-5-5"` (`eval-cases.spec.ts:503-508` pins that exact id), `"scenario": "canvas-labels.scenario.json"`.
  - The prompt names:
    - a canvas renderer `Globe` that the agent writes in `host.ts` next to `main.eligian`, as a canvas 2D renderer (`contextType = '2d'`) with no third-party packages;
    - one timeline `globe` of 10 s that turns the globe by animating its `rotation` parameter from 0 to 360;
    - the ids `#globe` (the canvas element, a CSS size of 640 × 480) and `#label-iss` (inside `#globe`, a label pinned to the anchor named `ISS`);
    - attaching the canvas once, before the timeline starts.
  - The `assertions`:
    - `{ "kind": "source.extensions", "module": "./host.ts", "operations": [], "renderers": ["Globe"] }`;
    - `{ "kind": "files.exist", "paths": ["host.ts"] }`;
    - `{ "kind": "controllers.used", "all": ["CanvasController", "PinnedLabelController"] }`, which counts init actions because `operationLists` walks `initActions` (`assert.ts:314-321`);
    - `{ "kind": "operations.used", "all": ["animateParameter"] }`;
    - `{ "kind": "source.blocks", "keyword": "init" }` (at least one; no `equals`, so a comment naming `init` cannot fail a correct program);
    - `{ "kind": "timelines.count", "equals": 1 }`;
    - the storyboard kinds `storyboard.exists`, `storyboard.beatsCovered`, `beats.min` (`n: "storyboard"`).
- **`canvas-labels.scenario.json`**: steps `{ "snapshot": "start" }`, `{ "seek": 5 }`, `{ "snapshot": "mid" }`. Assertions:
  - `{ "after": "start", "timeline": "globe" }`;
  - `{ "after": "start", "selector": "#globe", "controllers": ["CanvasController"] }`;
  - `{ "after": "start", "selector": "#label-iss", "controllers": ["PinnedLabelController"] }`;
  - `{ "after": "mid", "selector": "#label-iss", "visible": true }`.

  `Assertion.controllers` is `Schema.Array(Schema.String)` (`smoke/scenario.ts:41`).
- **`canvas-labels/brief.md`**: a copy of the `host-module` fixture's layout (`evals/mcp/cases/host-module/brief.md`) with these differences:
  - `- tree: 2` (C-12);
  - the idea verbatim from the case prompt (`eval-cases.spec.ts:621` compares it);
  - R3 `main.eligian`;
  - H1 `canvas` with a detail;
  - H4 answered ("a globe turned by `rotation` 0→360 over the timeline; a label pinned at ISS").
- **Reference solution** `__tests__/__fixtures__/mcp-solutions/canvas-labels/`:
  - `main.eligian`: the `examples/canvas-globe/main.eligian` pattern without the shader; `init` holds the CanvasController and one PinnedLabelController with `"ISS"`;
  - `host.ts`: the `examples/canvas-globe/host.ts` 2D `Globe` with no `import` at all (inline structural types), so the eval project, which installs only `eligian`, bundles it;
  - `layout.html`, `styles.css` (`#globe { position: relative; width: 640px; height: 480px; }`, the label `position: absolute`);
  - `STORYBOARD.md` with the beats that `storyboard.beatsCovered` reads.
- **Counts that move**:
  - `CASE_IDS` 14 → 15 (`mcp-solutions-1.spec.ts:21-22`, "the solution count is 15");
  - `SOLUTION_PARTS[0]` becomes `['audio-lyrics', 'canvas-labels']` (`mcp-solutions-harness.ts:46-58`). Part 1 holds the fewest solutions, since it also runs the port-from-json source;
  - `mcp-solutions-brief.spec.ts:34-36` twelve → thirteen;
  - `eval-cases.spec.ts`: `CASE_IDS` gains `'canvas-labels'` (`:107-122`), "the 14 eval cases" / "exactly the 14 ids" → 15 (`:468`, `:478`), "exactly the 12 cases without start/ have brief.md" → 13 (`:608-612`), and `COVERAGE['canvas-labels']` gets one row per assertion (C-13);
  - "Plan F2, for all 14 cases" (`:165`), the comment, → 15.

### 7. LANGUAGE_SPEC.md (FR-001–FR-008, SC-001–SC-006)

The sections are written in the house style of §3.5 and §8.1.1:
- a `**Syntax**:` block holds placeholders;
- an `**Example**:` block is a complete program or a fragment that parses;
- **Rules** are a bullet list;
- codes are in code spans.

Heading levels: §3.2.6 is `####`, like §3.2.5 (`:537`). §8.1.2 and §8.1.3 are `###`, like §8.1.1 (`:2595`).

- **§3.2.5** (FR-001): the title, the declaration block (`:543-554`) with `renderer Globe`, and the module block (`:557-566`) with `export const renderers = { Globe };   // classes implementing IRenderer`. There is a new **Renderers** paragraph, the README contract in short (`node_modules/eligius/README.md:750-771`). The **Rules** and **Preview** bullets are extended. The declaration block stays a fragment: no `timeline`, and it parses (SC-006).
- **§3.2.2** (FR-005): Import Types, Type Inference, and one line `import globeFrag from "./globe.frag"       // Inferred as 'shader'` in the **Examples** block (`:428-437`).
- **§3.2.6 Shader imports** (new, after §3.2.5, before `### 3.3`): the rules of FR-005, with the template-name examples (`./globe.frag` → `template:shader/globe.frag`, `../shared/noise.glsl` → `template:shader/../shared/noise.glsl`), and one fragment example: `import globeFrag from "./globe.frag"` + `extensions "./host.ts" { renderer Globe }` + `init [ selectElement("#stage") addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag }) ]`. It has no timeline, so it is parsed only. Its file names are those of `examples/canvas-globe/`.
- **§3.5** (R-2, SC-002): after "**Setup belongs in `init`** …" (`:1007-1009`), one sentence: "Why canvases go here: §8.1.2, **Attach canvases in `init`**."
- **§8.1.1** (FR-003): the two rows in alphabetical position: the table is sorted by name (`:2613-2621`), so `CanvasController` becomes the **first** row and `PinnedLabelController` goes between `NavigationController` and `ProgressbarController`. `LottieController` gets `url` (url), `target` (string). The **IDE Support** list (`:2680-2686`) is rewritten as FR-003 says: the `- **Label ID autocomplete**` bullet (`:2685`) names `LabelController`'s first argument and `PinnedLabelController`'s third (`translationKey`), and two bullets are added, `- **Renderer name autocomplete**` (at `CanvasController`'s first argument, the renderers declared in `extensions`) and `- **Target autocomplete**` (at `PinnedLabelController`'s first argument, the `CanvasController` targets). The test of the §8.1.1 row in the test plan reads these lines.
- **§8.1.2 Canvas rendering and pinned labels** (FR-002): **Syntax** blocks for the two `addController` forms (placeholders); the argument lists; the CSS-size rule; anchors; **Placement** (the rule); the bold lead **Attach canvases in `init`**; the codes. Then one `**Example**:`, the `examples/canvas-globe/main.eligian` program (`:12-34`) verbatim (C-14), the `host.ts` outline (a `ts` block, not checked), and the line "JSON path: `initActions[<i>].startOperations`" followed by a `json` block. That block is produced, not typed: `compileWithMap(source, { sourceUri })` on a temp copy, `normaliseIds` (`compiler/__tests__/config-baseline.ts:23-33`, `(value: unknown) => Json`; UUID-shaped strings become `"<id>"`, which is §11.2's rule, `LANGUAGE_SPEC.md:2984`, for UUID ids), `JSON.stringify(…, null, 2)`. `<i>` is the index of the action named `init` (`initActions` is `[init]` there, since canvas-globe has no globals: §3.5, "Without program-level globals there is no `init-globaldata`").
- **§8.1.3 Frame parameters** (FR-004): the two **Syntax** lines; the 13 easings in H2 order (the same list as `__tests__/constant-list-completion.spec.ts:23-37`); targets; the D6 placement table (position → result → code); one fragment example (an `init` that attaches the canvas and a `LottieController` with `target`, plus an `action` with `setParameter`). It has no timeline, so it is parsed only. An `at` example with `animateParameter` would need a timeline, which makes it a complete program; it may be one, checked next to the canvas-globe files.
- **§2.4, grammar summary, header, Appendix C** (FR-006): the keyword block gains `renderer shader` as a seventh line, after `init`. The **Import keywords** bullet (`:216`) gains "`renderer` (contextual, inside an `extensions` block), `shader` (contextual, an asset type)". The grammar summary block (the unheaded fenced block starting `EligianFile     :=`, after §13.7):
  - `ProgramElement := … | InitBlock`;
  - `InitBlock := 'init' '[' Operations ']' ('[' Operations ']')?`;
  - `ImportStatement := … | ExtensionsImport` (the grammar's rule, `eligian.langium:155-156`);
  - `ExtensionsImport`, `HostDeclaration`, `HostRenderer := 'renderer' ID`;
  - `AssetType := 'html' | 'css' | 'media' | 'shader'`.

  The header becomes version 1.9.0, with the date and **Recent Changes** (v1.9.0) naming spec 060. Appendix C gets a `1.9.0 | 2026-12-21 | **Spec 060 - Canvas rendering** …` row above 1.8.0.
- **FR-007**: each of the 13 codes appears in its construct's section: phase 1 codes in §8.1.2 / §8.1.3, `duplicate-init-block` already in §3.5 (`:983`), `canvas-controller-in-timeline` in §3.5 and §8.1.2, phase 3 codes in §3.2.5, phase 4 codes in §3.2.6.

### 8. The tour canvas (FR-010, FR-021, SC-016, SC-017, SC-024)

Program (`examples/eligian-tour/tour.eligian`):
- In the `extensions` block (`:42-45`, inside the `extensions-declaration` marker, C-6): `renderer Orbit`.
- New program-level `init` block right after the `@mcp-end` of that marker, the tour's first (D-8):

  ```eligian
  init [
    selectElement("#c5-fx-orbit")
    addController("CanvasController", "Orbit", "orbit")
    selectElement("#c5-fx-pin")
    addController("PinnedLabelController", "orbit", "moon")
  ]
  ```

  Both are attached once, at `engine.init()`. The `Engine Reach` on leave (`:747-754`) does not detach them, and `tour-controllers.spec.ts` checks only the lifecycle blocks of timelines.
- `Engine Reach` sequence (`:757-`), after beat 8 (`:830-838`):
  - beat 9 `for 8s as b9`: narrate (renderer declared in `extensions`, exported by host.js, attached in `init`; "drawn by host.js right now"), `revealBlock("#c5-code-canvas")`, `spotlight("#c5-tok-canvas")`, `callout("#c5-cl-canvas", …)`, `demo("#c5-fx-canvas")`;
  - beat 10 `for 8s as b10`: narrate (an `animateParameter` in this beat drives `angle`; the moon label follows), `revealBlock("#c5-code-param")`, `spotlight("#c5-tok-param")`, `callout("#c5-cl-param", …)`, `animateParameter("orbit", "angle", 0, 360, "easeInOutSine")`, `demo("#c5-fx-canvas")`;
  - the recap becomes `b11` and its narration names the canvas ("… host code, a canvas …").

  A sequence item's start block is a timeline action's start operations, where `animateParameter` is allowed (D6 amendment, `roadmap.md:55`). Beat 6 narration (`:808`) changes "one of nine" to "one of eleven". The callout (`:810`) is as in C-5. The header comments (`:724`, "controllers (nine of them)", and the chapter's REAL list `:725-729`) are updated.

`host.js`:
- `export const renderers = { Orbit };`;
- `class Orbit` with `contextType = '2d'`, `parameterNames = ['angle']`, class methods `setup`, `render`, `dispose`, `setParameter`, `project`, the `examples/canvas-globe/host.ts` structure in JS (draw only when `typeof ctx.arc === 'function'`; project from `canvas.clientWidth` / `clientHeight`, which are 0 under jsdom, so projections are position-independent there and `--determinism` holds, as for canvas-globe);
- the named anchor `moon` sits on a circle at `angle`; any other anchor returns `false`;
- the file header comment names the renderer.

`layout.html` (`#ch5`, `:520-614`):
- two code blocks `pre#c5-code-canvas.code` (tokens incl. `#c5-tok-canvas`) and `pre#c5-code-param.code` (`#c5-tok-param`), placed before `#c5-code-recap`;
- an effect panel `div#c5-fx-canvas.fx` before `#c5-fx-done`, containing `div#c5-fx-orbit` (the canvas host) with `span#c5-fx-pin` inside it (C-7);
- callouts `div#c5-cl-canvas.callout`, `div#c5-cl-param.callout`;
- two chips and the `data-controller` attributes in `#c5-fx-ctrl` (C-5);
- `:672`'s comment changes "the nine controllers" to "the eleven controllers";
- the file's header map (`:14`) is updated if it lists panels.

`tour.css`:
- `#c5-fx-orbit { position: relative; width: …; height: …; }` (the canvas needs a CSS size, README `:803`);
- `#c5-fx-pin` with a margin offset, no `transform` (placement rule);
- the anchor pairs `#c5-tok-canvas { anchor-name: --c5-cl-canvas; }` / `#c5-cl-canvas { position-anchor: --c5-cl-canvas; }` and the same for `param`, beside `:357` / `:428`, plus the narrow-screen list at `:575`;
- the beat map lines `#c5-code-canvas, #c5-fx-canvas { --beat: 9; }`, `#c5-code-param { --beat: 10; }`, `#c5-code-recap, #c5-fx-done { --beat: 11; }` (was 9, `:1714`).

`storyboards/chapter-06-engine-reach.md`:
- the intro (`:7`) says eleven controllers and names the canvas;
- new sections `### Beat 9 — canvas (65–73 s, \`as b9\`) **new**` and `### Beat 10 — frame parameters and a pinned label (73–81 s, \`as b10\`) **new**`;
- the recap becomes `### Beat 11 — recap (81–89 s, \`as b11\`)`;
- beat 6's text (`:221`, `:231`) and §5 Files (`:353`: code blocks, effect panels, callouts counts) are updated;
- §2 acceptance gains the canvas checks.

`examples/README.md` gains the `## Canvas Globe` section (FR-009) after "The Eligian Tour" (`:6-24`).

### 9. Snippets: `packages/extension/snippets/eligian.json` (FR-018, SC-020)

Two entries are appended:

```json
"Init block": { "prefix": "init", "description": "Program-level init block: start operations, optional end operations",
  "body": ["init [", "\t$1", "] [", "\t$0", "]"] },
"Canvas": { "prefix": "canvas", "description": "Attach a host renderer and a pinned label in init",
  "body": ["init [", "\tselectElement(\"${1:#canvas}\")",
           "\taddController(\"CanvasController\", \"${2:<Renderer>}\", \"${3:target}\", { $4 })",
           "\tselectElement(\"${5:#label}\")",
           "\taddController(\"PinnedLabelController\", \"${3:target}\", [0, 0, 0])$0", "]"] }
```

The test's `expand` (`completion/__tests__/timeline-events.spec.ts:139-145`) turns `${2:<Renderer>}` into `<Renderer>`, which sits inside a string literal and so parses. Neither name contains `imeline` and neither is `Library`, so the test appends a timeline (`:150-153`).

### 10. READMEs, CHANGELOG, AGENTS.md (FR-015 record, FR-016, FR-017)

- **`README.md`**: one bullet in "🎨 Concise, Readable Syntax" (`:73-79`): "**Canvas rendering**: host renderers on a canvas (`renderer` in `extensions`, `CanvasController`), labels pinned to projected points, `setParameter` / `animateParameter` with easings, shader imports as templates, attached once in an `init` block".
- **`packages/extension/README.md`**: the **Host modules** bullet (`:14`) adds "and renderers … in an untrusted workspace a declared renderer is a stand-in that draws nothing". There is a new **Canvas** bullet (renderer and target completion, anchor and placement checks, shader Go to Definition and hover, shader hot reload in the preview). The **Snippets** bullet (`:28`) lists `init` and `canvas`.
- **`packages/cli/README.md`**: under "Specify Output File" (`:59-64`), one paragraph on `<out>.templates.json` (written next to `-o <file>` when the program imports shaders; with `-o -` nothing is written and a note goes to stderr, phase 4 FR-015). `#### Limits` (`:392-411`) gains "**Canvas renderers** run against fake 2D / WebGL contexts under jsdom: setup, parameters and projection run, nothing is drawn; look at the result in `eligian dev`".
- **`AGENTS.md`**: one new "DSL features" line: "**Canvas rendering** (spec 060): `renderer` in `extensions`, `CanvasController` / `PinnedLabelController`, `setParameter` / `animateParameter`, `init [ … ] [ … ]`, shader imports → `template:shader/<path>` (`compiler/operations/host-operations.ts`, `utils/shader-imports.ts`, `compiler/transformers/init-transformer.ts`, `validators/shader-validator.ts`)". The **Host modules** line gains `renderer Globe` in its example.
- **`CHANGELOG.md`**: one `Unreleased` → `### Added` bullet starting "**Canvas rendering documentation (spec 060 phase 5).**", naming the LANGUAGE_SPEC sections, `map-canvas-rendering` and the three other chunks, the shorter AGENTS.md index, the prompt step, the tour beats and the eleven-controller correction, the snippets, and the eval case `canvas-labels`. Nothing else in `Unreleased` changes (SC-019).

## Data and generation

- **Docs** (`pnpm -C packages/cli generate:knowledge`, and every CLI build through `esbuild.mjs`): inputs are `mcp/knowledge/curriculum/**`, the tour and starter markers, and the metadata. Outputs are `dist/docs/{index.json,agents-block.md,curriculum/*.md,generated/**}`. Drift is caught by `agents.spec.ts` (`block === agentsMdBlock(index)`, ≤ 8192, `:533-546`), `mcp-instructions.spec.ts:319-324` (the block over a freshly generated index), `mcp-knowledge.spec.ts` (chunk list, counts, word caps, probe snapshots, `:655-773`), `brief-tree.spec.ts:567` (docs ids exist) and `mcp-prompts.spec.ts:56` (prompt doc ids exist).
- **Probe snapshots**: `__tests__/__snapshots__/probes/<id>-<n>.json.snap`, written by a local run (C-10) and committed.
- **Tour goldens**: `compile.json` updated from the spec's reported value (C-3); `configs-before/examples/eligian-tour/tour.eligian.json` rewritten for the tour alone through `compileForBaseline` (C-4). No other golden changes. Check after writing: `git status --short -- packages/*/src/**/__fixtures__` lists only these two (and the new fixtures).
- **LANGUAGE_SPEC §8.1.2 JSON**: produced by the procedure in module 7 and pasted in. `language-spec-canvas-blocks.spec.ts` is its drift test.
- **Generated code**: none. No grammar change, so no `langium:generate`. `registry.generated.ts`, `operations.generated.ts` and `controllers.generated.ts` are only read by the tests (they are gitignored and rebuilt by `pnpm build`).

## Test plan

Language specs use `createTestContext()` in `beforeAll` (`__tests__/test-helpers.ts:337`, `parse: ReturnType<typeof parseHelper<Program>>`). The LANGUAGE_SPEC tests read `path.resolve(here, '../../../../LANGUAGE_SPEC.md')`, normalise `\r\n?` to `\n`, and slice a section from its heading line to the next heading of the same or a higher level. One helper `sectionOf(spec, headingPrefix)` serves both spec files; it is duplicated, since only two files use it. CLI tests that need the bundle call `requireFreshBundle()`. Spawned tests use `process.execPath` + `packages/cli/bin/cli.js` (`agents.spec.ts:574-577` pattern).

| FR / SC | Spec file | describe / it | Assertions |
|---|---|---|---|
| FR-001 / SC-001 | `language/src/__tests__/language-spec-canvas.spec.ts` (NEW) | `describe('§3.2.5 renderers')`: `it('declares renderer Globe and the contract')` | `sectionOf('#### 3.2.5')` contains `renderer Globe` and each of the 15 strings of SC-001 (`it.each`) |
| FR-002, FR-003 / SC-002 | same | `describe('§8.1.2 canvas and pinned labels')` (`it.each` over the SC-002 strings); `it('§3.5 points to Attach canvases in')`; `describe('§8.1.1 table')`: `it('one row per controller of the installed eligius')`, `it('LottieController has target')`, `it('IDE Support names the labelId parameters and the canvas completions')` | substrings; table rows `/^\| \`(\w+)\`/m` from §8.1.1, `sort()` equals `CONTROLLERS.map(c => c.name).sort()` (`completion/metadata/controllers.generated.ts:29`); exactly one row each for the two new names; IDE Support (FR-003): the §8.1.1 line starting `- **Label ID autocomplete**` (today `LANGUAGE_SPEC.md:2685`) contains `LabelController` and `PinnedLabelController`, and the `**IDE Support**:` list of §8.1.1 (from that line to the next heading) contains `CanvasController` on a line that also contains `renderer`, and `PinnedLabelController` on a line that also contains `target` |
| FR-004 / SC-003 | same | `describe('§8.1.3 frame parameters')`: `it('names every easing of the metadata')` | easings from `OPERATIONS.find(o => o.name === 'animateParameter')!.parameters.find(p => p.name === 'easing')!.type` (`completion/metadata/operations.generated.ts:19-31`, `type: string \| Array<{ value: string }>`), each in the section; the six other strings |
| FR-005 / SC-004 | same | `describe('§3.2.2 and §3.2.6 shaders')` | Import Types list contains `` `shader` ``; the Type Inference line holding `.frag` also holds `.vert`, `.glsl`, `shader`; §3.2.6 strings |
| FR-006, FR-007 / SC-005 | same | `describe('keywords, grammar summary, version')`: `it('§2.4 block has renderer and shader')`, `it('Import keywords marks them contextual')`, `it('reserved sentence has neither')`, `it('grammar summary')`, `it('version 1.9.0 and Appendix C')`; `it.each(CODES)('documents %s')` | whitespace-split words of the §2.4 fence; the `- **Import keywords**` line; the `**Reserved keywords**` paragraph; the `EligianFile     :=` fence contains `InitBlock`, `HostRenderer`, `'shader'`; `**Version**: 1.9.0`; a row starting `\| 1.9.0`; 13 literal codes |
| FR-008 / SC-006 (fragments) | same | `describe('code blocks')`: `it('the sections hold a complete program')`, `it.each(fragments)('fragment %# parses')`, `it('§3.2.2 Examples has the shader line')` | extraction: fenced `eligian` blocks in the five sections whose preceding non-blank line is not `**Syntax**:`; `/^timeline\s+"/m` makes a block a program (≥ 1 program); each fragment: `(await ctx.parse(block)).parseResult` has `lexerErrors` and `parserErrors` empty |
| FR-008 / SC-006 (programs, JSON) + C-14 | `language/src/__tests__/language-spec-canvas-blocks.spec.ts` (NEW) | `describe('complete programs in the canvas sections')`: `it.each(programs)('program %# checks clean next to its files')`; `it('§8.1.2 has no warnings')`; `it('§8.1.2 JSON is the compiler output')`; `it('§8.1.2 is examples/canvas-globe/main.eligian')` | per program, `fs.mkdtempSync(path.join(os.tmpdir(), 'lang-spec-'))`; files named by `"./x"` literals (import, layout, styles, extensions) copied from `examples/canvas-globe/` or `__fixtures__/language-spec-canvas/`, and an unknown one fails the test; `await Effect.runPromise(checkFiles([file]))` (`compiler/pipeline/check.ts:91`, `(filePaths: readonly string[], options?: CheckOptions) => Effect<readonly CheckFileResult[], never>`); `diagnostics.filter(d => d.severity === 'error')` empty, `'warning'` also empty for §8.1.2; JSON: `compileWithMap(source, { sourceUri })` (`compiler/pipeline.ts:265`, `(source: string, options?: CompileOptions) => Effect<{ config; map; host?; templates? }, CompileError>`), `normaliseIds(config.initActions[i].startOperations)` `toEqual(JSON.parse(block))`, `i` parsed from the "JSON path:" line; the files run one after another (shared services, `check.ts:30`) |
| FR-011 / SC-007 | `cli/src/__tests__/mcp-knowledge.spec.ts` | `FR_039_CHUNKS` gains the four (`mapping`); "ships the FR-039 chunks" counts `mapping: 15`; `mapChunks` length 16 (`:757`); new `it('map-shaders probe compiles to a template reference')`; new `it.each(CANVAS_CHUNK_TERMS)('%s teaches what FR-011 lists')` | `kinds.get(id) === 'mapping'`; word caps (`:724-731`, `:261`); snapshots per probe; the generated `curriculum/map-shaders.md` contains `"template:shader/probe.frag"`; key terms: `readText(path.join(CURRICULUM, \`${id}.md\`))` (`CURRICULUM` and `readText` exist, `mcp-knowledge.spec.ts:63`, `:97`) contains every term of its row: `map-canvas-rendering` ⊇ {`renderers`, `init`, `rendererOptions`, `context.options`, `stand-in`, `eligian dev`, `canvas-controller-in-timeline`}; `map-pinned-labels` ⊇ {`descendant`, `margin`, `translationKey`, `locales`, `invalid-pinned-label-anchor`, `project`}; `map-frame-parameters` ⊇ {`unknown-parameter-target`, `animate-parameter-placement`, `animate-parameter-in-end`, `animate-parameter-open-range`, `LottieController`}; `map-shaders` ⊇ {`template:shader/`, `shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`, `.templates.json`, `eligius-E001`}. So a chunk within the word caps that drops a topic of FR-011 (the placement rule, the stand-in, a D6 code) fails |
| FR-011 / SC-008 (A-1) | `cli/src/__tests__/mcp-docs.spec.ts` | `describe('canvas chunks by query')`: `it.each([['canvas renderer','map-canvas-rendering'], ['pinned label anchor','map-pinned-labels'], ['animateParameter easing','map-frame-parameters'], ['shader frag template','map-shaders']])('%s → %s in the first 3')`; `it('ids map-canvas-rendering, detail: true returns the body')` | `searchIndex(knowledge, query, 8).slice(0, 3).map(h => h.id)` contains the id; `call({ ids: ['map-canvas-rendering'], detail: true })` payload holds the body text (a heading of the chunk) |
| FR-012 / SC-009 | `cli/src/__tests__/brief-tree.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts` (+ the same greps in compliance) | brief-tree: two `DOCS` rows (C-8); existing `it('every docs id is in the generated index.json')`; existing `TREE_VERSION` assertion. mcp-knowledge: new `describe('FR-012 pointers in existing chunks')` with `it('each names renderers and map-canvas-rendering')`, `it('host-modules-contract Renderers section names the four chunks')`, `it('the Yes line names a canvas (a renderer)')`, `it('map-imports-and-assets has a shader row')` | `question('H4').docs` contains both; ids exist; over `readText(path.join(CURRICULUM, file))`: `renderer` in each of the three files and `map-canvas-rendering` in each of the four; the `## Renderers` section (to the next `## `) contains the four ids; the line starting `- **Yes**:` of `assets-and-host-modules.md` contains `canvas` and `(a renderer)`; a line starting `\|` of `map-imports-and-assets.md` contains `.frag` and `template:`. The SC-009 greps also run verbatim in compliance |
| FR-013 / SC-010 | `cli/src/__tests__/agents.spec.ts`, `mcp-instructions.spec.ts` | agents: replace `it('every non-operation, non-example id with title and path')` with `it('every non-operation, non-example id by name on its kind's line')`; keep the two size tests; `it('no per-chunk index line')`. mcp-instructions `describe('agentsMdBlock')`: the first `it` expects `Curriculum (curriculum/<id>.md): map-timelines, storyboard`, `Reference (generated/<id>.md): config-shape`, `Starters (generated/starters/<name>.md): blank` | for each entry: the line `${label} (${pattern}): …` of its kind (the label through the same mapping, re-declared in the test) lists its name; `pattern.replace(/<id>\|<name>/, name).split(';')[0] === chunkFile(entry)`; `fs.existsSync(path.join(DIST_DOCS, file))`; `block` contains `index.json`; no line matches `^- <id>: ` for any index id; byte count `console.info`'d for compliance |
| FR-014 / SC-011 | `cli/src/__tests__/mcp-prompts.spec.ts` | "names only existing doc ids and tools, from one source": `docIds` `toEqual` the eight ids; "has fifteen numbered steps in order": `[1..15]`, `numbered[7].line` contains `host-modules-contract`, `map-canvas-rendering`, `map-pinned-labels`, and FR-014's condition and object, `H1` and `extensions`; `numbered[6].line` is still the layout step (contains `Write the layout and the CSS`) and `numbered[8].line` is the old step 8 (contains `Write the timelines`), which pins R-3's order (after layout and CSS, before the timelines); `numbered[14]` is the old last step; "is at most 4,096 chars" | as today, indices shifted by one after step 7; the printed length goes to compliance |
| FR-015 / SC-012 | `mcp-knowledge.spec.ts` (`STARTERS` length 4, `:221`, unchanged); `cli/src/__tests__/init.spec.ts` | `it('--template canvas is an unknown template')` (spawned real entry, `requireFreshBundle`) | `findStarter('canvas') === undefined`; exit status 2; stderr+stdout contains `Unknown template 'canvas'` |
| FR-019 / SC-013 | `cli/src/__tests__/mcp-evals-assert.spec.ts` `describe('source.extensions')` (`:918-`); `eval-cases.spec.ts` | `it('renderers: passes when declared')`, `it('renderers: fails naming the renderer')`, `it('renderers without operations is refused')`, `it('a misspelt renderer key is refused')`; eval-cases `it('canvas-labels pins Globe, contextType 2d, animateParameter, both controllers')` | `evaluate(…).pass`; `detail` contains `extensions "./host.ts" declares no renderer Globe`; `parseAssertions([...])` `{ ok: false }` for `{kind, module, renderers}` and for `renderer: [...]`; prompt substrings; assertion objects found with `covers` |
| FR-020 / SC-014 | `mcp-solutions-1.spec.ts` (`describeSolutions(SOLUTION_PARTS[0])` runs it), `mcp-solutions-brief.spec.ts`, `eval-cases.spec.ts` | existing cases over the new id; "the solution count is 15"; "thirteen cases have a brief fixture" | `runGateSteps` steps 1–5 green (strict check, fmt, smoke `--determinism` + scenario, assertions); fixture confirms (`confirmBriefFixture`, `mcp/evals/brief-fixture.ts:62`) |
| R-6 / SC-015 | `cli/src/__tests__/evals-harness.spec.ts` | `it('--case canvas-labels is a known case')` | `parseHarnessArgs(['--case', 'canvas-labels'], CASE_IDS)` (`mcp/evals/harness.ts:76`, `(argv: readonly string[], knownCases: readonly string[]) => HarnessArgs \| 'help' \| string`) is an object with `cases: ['canvas-labels']`; `CASE_IDS` from `./mcp-solutions-harness.js` |
| FR-010 / SC-016, FR-021 / SC-024 | `cli/src/__tests__/tour-canvas.spec.ts` (NEW) + `__fixtures__/tour-canvas.scenario.json`; `tour-beat-map.spec.ts` (unchanged) | `it('the scenario reaches the canvas beats; controllers attached')` (spawned `smoke examples/eligian-tour/tour.eligian --scenario <fixture>`, `requireFreshBundle`); `it('the controller chips are the installed controllers')`; `it('the tour has no shader')` | exit status 0; scenario steps `{ "navigate": "Engine Reach" }`, `{ "seek": 75 }`, `{ "snapshot": "canvas" }`, assertions `{ "after": "canvas", "selector": "#c5-fx-orbit", "controllers": ["CanvasController"] }`, `{ …"#c5-fx-pin", "controllers": ["PinnedLabelController"] }`, `{ "after": "canvas", "timeline": "Engine Reach", "position": 75 }`; and, because both controllers are attached by the program-level `init` at `engine.init()` and so are present at any position, assertions that only the beats can satisfy: `{ "after": "canvas", "selector": "#c5-code-canvas", "hasClass": "in" }` (beat 9's `revealBlock`, which adds `in`, `presentation.eligian:21-26`), `{ …"#c5-code-param", "hasClass": "in" }` (beat 10's), `{ …"#c5-fx-canvas", "hasClass": "active" }` (`demo` adds `active`, `presentation.eligian:81-86`), `{ …"#c5-code-recap", "notHasClass": "in" }` (beat 11 has not run, so the seek did not overshoot). `hasClass`, `notHasClass` and `position` are existing assertion keys (`smoke/scenario.ts:31-49`). JSDOM over `layout.html`: `const names = [...#c5-fx-ctrl .fx-chip].map(c => c.dataset.controller)`; `expect([...names].sort()).toEqual(CONTROLLERS.map(c => c.name).sort())` (arrays, not sets, so a duplicated or missing chip fails) and `expect(names).toHaveLength(CONTROLLERS.length)` (SC-024's count; `CONTROLLERS` from `@eligian/language/mcp`, `language/src/mcp.ts:41`); no `.frag` under the tour, no `template:` / `shader` on non-comment lines |
| SC-017 | `mcp-brief-adopt.spec.ts`, `mcp-brief-additions.spec.ts`, `mcp-runtime-claims.spec.ts`, `mcp-tool-mix.spec.ts`, `review.spec.ts`, `package-bin.spec.ts`, `language/src/compiler/__tests__/origin.spec.ts` (A-4) | existing | pass; `compile.json` (C-3) and the tour config golden (C-4) updated; each update named in compliance |
| FR-018 / SC-020 | `language/src/completion/__tests__/timeline-events.spec.ts` | existing `test.each` covers the two entries; new `test('the canvas snippets')` | `Object.keys(snippets)` length 9, contains `Init block`, `Canvas`; prefixes; joined bodies contain `init [`, `addController("CanvasController"`, `addController("PinnedLabelController"` |
| FR-009 / SC-021, FR-016 / SC-018, FR-017 / SC-019, SC-022 | `canvas-globe-example.spec.ts` (unchanged); compliance greps and `git diff` | — | the SC greps verbatim; SC-022's `git diff --name-only 1b52140` + `git ls-files --others` ⊆ the amended table |
| SC-023 | gates | — | the full list below |

## Build integration

- **package.json / exports / files**: no change in any package. `dist/docs/**` is already in `packages/cli`'s `files`. `package-bin.spec.ts` lists every curriculum `*.md` from the source tree into the expected tarball (`:355-379`), so the four chunks are checked to ship with no edit.
- **`packages/cli/esbuild.mjs`**: unchanged. No new import on any entry path. The generator run inside the build picks up the new chunks.
- **`.vscodeignore` / extension build**: unchanged. `snippets/eligian.json` is already in the allow-list (`build-output.spec.ts:83-90`).
- **MCP start path**: `prompts.ts` and `instructions.ts` change only strings and records; no `console.*` and no `process.std*`.
- **CHANGELOG / READMEs / AGENTS.md**: module 10.
- **Gates**:
  - every group: `pnpm typecheck`, scoped vitest (`pnpm -C packages/<pkg> exec vitest run <files>`), `pnpm check`;
  - `pnpm -C packages/cli build` before every group whose tests read `dist/docs` or spawn the real entry (agents, init, tour-canvas, mcp-solutions);
  - `pnpm effect:check:cli` after the groups touching `prompts.ts` / `assert.ts`;
  - the tour group: `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian --determinism`;
  - last group: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, `pnpm run ci`, `pnpm effect:check` (both), the three example gates, `node packages/cli/bin/cli.js smoke examples/canvas-globe/main.eligian --determinism`, and `pnpm test:coverage:ci`.
- **Not run in CI**: `pnpm evals:mcp --case canvas-labels --runs 3`, recorded `pending user` (R-6, SC-015).

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **AGENTS.md block budget** (8192, 6 bytes left today). | FR-013 lands first, in its own group, before any chunk (task order); it frees ≈ 2340 bytes. The size tests run over a freshly generated index (`mcp-instructions.spec.ts:319-324`) as well as the built one. The `Record<ChunkKind, …>` forces every new kind onto a line. |
| **Search ranking** misses the first three (C-11). | Titles and use cases carry the singular query tokens (module 3 table). The `animateParameter` query routes two hits above all others, so the chunk must win the rest: title (8 + 8) + use case (4 × 3) is above every other non-routed chunk's maximum for those tokens. SC-008 fails visibly if not. |
| **Concurrency on the Langium singleton** (`checkFiles` shares `getOrCreateServices()`, `check.ts:30`; the generator compiles probes one by one). | The complete-program checks run sequentially in their own spec file. Fragments parse in the separate `createTestContext()` services. No language source changes, so the MCP / editor paths are untouched. |
| **jsdom globals** (tour and solution smoke). | Both renderers follow `examples/canvas-globe/host.ts`: draw only with a real 2D API, project from `clientWidth` / `clientHeight` (0 under jsdom), so projections are constant and `--determinism` holds. The canvas host and the label sit inside a hidden chapter at `engine.init()`; `renderWhenHidden` stays false (README `:789-797`). If `--determinism` flags the label's `style`, the anchor is made a fixed point (as canvas-globe's `ISS`) before anything else changes. |
| **stdout pollution**. | No CLI or MCP output path changes. `mcp-stdout.spec.ts` is unaffected. The README text about `-o -` matches phase 4 (sidecar note on stderr). |
| **Startup time**. | Four more chunks in `dist/docs`, read lazily by `loadKnowledge`. No new import on the CLI or MCP entry. |
| **Windows paths / CRLF**. | Every Markdown read normalises `\r\n?`; temp copies use `path.join`; compiled JSON is compared after `normaliseIds`, never with absolute paths (`template:shader/globe.frag` is POSIX on both). |
| **Goldens drift** (C-3, C-4). | Only the two named files change. A `git status` check in the tour group catches an accidental full `--write` of `configs-before/`. |
| **Snapshot creation in CI** (C-10). | The snapshots are generated locally in the chunk group and committed. The build stage fails a group whose snapshot files are untracked. |
| **Tour keyword / name collisions**: the `renderer Orbit` name versus actions and operations (`host-name-clash`). | `Orbit` is not an Eligius operation or controller, and no tour action uses it. `check:examples` (`--max-warnings 0`) runs in the tour group. |
| **Coverage thresholds**. | No language source change. In the CLI, the `renderers` branch (pass / fail / absent) and the index lines are covered by SC-010 / SC-013 cases. `test:coverage:ci` runs in the last group. |
| **Text accuracy** (the docs claim behaviour). | Every claim cites the installed README or a phase 1–4 code / FR. Where the docs and the code disagree, the code wins and the gap is recorded in compliance (spec non-goals), not fixed. |

## Suggested task groups (for tasks.md)

1. **Spec amendments** A-1 … A-5 into spec.md (Review notes). Gate before everything else.
2. **AGENTS.md index** (FR-013): `instructions.ts`; `mcp-instructions.spec.ts` and `agents.spec.ts` cases; `pnpm -C packages/cli build`; SC-010 (size recorded); `effect:check:cli` not needed (no Effect code), `pnpm check`.
3. **Curriculum** [after 2]: the four chunks, `probe.frag`, FR-012 chunk edits, `tree.ts` H4 docs; `mcp-knowledge.spec.ts` (+ local snapshot run, C-10; the FR-011 key-term cases and the FR-012 pointer cases), `mcp-docs.spec.ts` search cases, `brief-tree.spec.ts` rows; build; SC-007–SC-009, SC-010 again.
4. **Prompt step** [after 3]: `prompts.ts`; `mcp-prompts.spec.ts`; SC-011; `effect:check:cli`.
5. **Eval assertion** [P with 2–4]: `assert.ts` `renderers`; `mcp-evals-assert.spec.ts`; SC-013 (assert half); `effect:check:cli`.
6. **Eval case** [after 5]: case, scenario, brief fixture, reference solution, the count and `COVERAGE` edits, `evals-harness.spec.ts` case; build; SC-013 (case half), SC-014, SC-015.
7. **LANGUAGE_SPEC** [P with 2–6]: module 7; the two language spec files; SC-001–SC-006.
8. **Tour canvas** [after 3, since the tour's example chunk is regenerated; P with 7]: module 8, `tour-canvas.spec.ts` + scenario fixture, the two goldens (C-3, C-4); build; the example gates + tour `--determinism`; SC-016, SC-017, SC-024.
9. **Reach text** [after 3, 7, 8]: READMEs, `examples/README.md`, CHANGELOG, AGENTS.md, snippets + `timeline-events.spec.ts`, `init.spec.ts` case; SC-012, SC-018–SC-021.
10. **Final gates**: SC-022 (footprint), SC-023 (full list + coverage), `compliance.md` with SC-015 `pending user`.

## Open questions

None blocking. Two notes for the user:
- Q1–Q7 were ruled overnight and confirmed by the user on 2026-12-21 (spec "Clarifications"); the plan follows those rulings.
- The tour renderer is named `Orbit` (target `orbit`, parameter `angle`, named anchor `moon`). It is a plan choice, not a spec requirement, and any name not clashing with an operation or controller works.

## Review notes

- Plan review (2026-12-21), all five issues applied, none rejected:
  - major, SC-009: the `- **Yes**:` line text in module 3 now reads "… (a renderer); see `map-canvas-rendering`", so the literal `(a renderer)` is there; the SC-009 checks are also automated in `mcp-knowledge.spec.ts` (test plan row FR-012 / SC-009), not left to the compliance greps.
  - minor, SC-016: `tour-canvas.scenario.json` gains assertions only beats 9 and 10 can satisfy (`hasClass` `in` on both code blocks, `active` on `#c5-fx-canvas`, `notHasClass` `in` on `#c5-code-recap`, `position: 75`), since the `init`-attached controllers are present at any position.
  - minor, FR-011: per-chunk key-term assertions in `mcp-knowledge.spec.ts`.
  - minor, FR-003 / FR-014: the IDE Support lines get a test in `language-spec-canvas.spec.ts` (module 7 now spells out the rewritten bullets); `mcp-prompts.spec.ts` pins `H1` / `extensions` in step 8 and the steps on either side of it.
  - minor, SC-024: the chip test compares sorted arrays and the count, so a duplicated chip fails; A-5 now keeps SC-024's count.
- Plan written 2026-12-21 from the reviewed spec. C-1 … C-5 need amendments A-1 … A-5 before tasks.md. C-6 … C-14 are plan readings that change no FR or SC text.
- Verified for this plan:
  - with typegraph: `ts_module_exports` on `mcp/instructions.ts`, `mcp/prompts.ts`, `compiler/pipeline/check.ts`, `mcp/knowledge/search.ts`, `mcp/evals/brief-fixture.ts`, `utils/shader-imports.ts`; `ts_navigate_to` on `compileWithMap`, `CONTROLLERS`, `PROBE_ASSETS`; `ts_type_info` on `compileWithMap`;
  - with Grep / Read: every other `file:line` above, the installed `eligius` 4.4.1 README sections and `dist/index.d.mts:1113`, `git show 42f9de1` (the phase 2 baseline edits), and the AGENTS.md block size (8186 bytes; per-chunk lines 3300 bytes, replacement 961 bytes, measured with `node` over `packages/cli/dist/docs/index.json`).

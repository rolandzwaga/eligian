# Tasks: canvas rendering, Phase 5: documentation and reach

**Input**: `specs/060-canvas-rendering/phase-5-docs-reach/spec.md` (FR-001 to FR-021, SC-001 to SC-024, readings R-1 to R-8, differences D-1 to D-8, Clarifications Q1 to Q7) and `plan.md` (corrections C-1 to C-14, amendments A-1 to A-5, Module design §1 to §10, "Test plan", "Data and generation", "Build integration", risks); roadmap §1 (success criterion), §2 (knowledge budgets), §3 (D1 to D7, D6 amendment), §4 "Phase 5 — documentation and reach", §6.
**Branch**: `chore/eligius-4.4.0` (HEAD `1b52140`). Nothing in this list commits; the user commits.

## How to read this list

- Tasks `T001` … are grouped into ordered **groups**. A group starts only when the previous group's gate is green. **The gate of every group:** `pnpm typecheck`, `pnpm check` (Biome autofix, 0 errors / 0 warnings), `pnpm run ci`, and the scoped vitest run of every spec the group created or edited. A group that edits `packages/cli/src/mcp/prompts.ts` or `packages/cli/src/mcp/evals/assert.ts` (the only Effect modules this phase touches; plan "Technical context") also runs `pnpm effect:check:cli` (0 errors / 0 warnings). `pnpm effect:check:language` runs only in the last group: no `packages/language/src` source module changes in this phase (plan "Summary").
- **[P]** marks a task that creates only NEW files, disjoint from every other task of its group; the [P] tasks of a group run in parallel. A task without [P] runs alone, in the listed order. Every task that edits an existing or shared file (`spec.md`, `instructions.ts`, `prompts.ts`, `tree.ts`, `assert.ts`, `mcp-solutions-harness.ts`, an existing spec, an existing curriculum chunk, `LANGUAGE_SPEC.md`, a tour file, a snapshot or golden, `snippets/eligian.json`, a README, `CHANGELOG.md`, `AGENTS.md`) is unmarked. The plan's suggested parallel groups (its "5 [P with 2–4]", "7 [P with 2–6]", "8 [P with 7]") are serialised here because each of them edits shared files.
- Every code task follows the repo order: **write the failing test first and run it red → implement → `pnpm check` clean → the verify command green**. "Run red" means: run the named command and see the new cases fail for the stated reason (not a syntax error in the test). A test that pins existing behaviour is marked "passes before the change"; it is still written first.
- Paths: Bash takes `/f/projects/eligius/eligian/...`; every other file tool takes `F:\projects\eligius\eligian\...`. Commands run from the repo root in Bash. `lang/` = `packages/language/src/`, `cli/` = `packages/cli/src/`, `ext/` = `packages/extension/`, `tour/` = `examples/eligian-tour/`, `cur/` = `packages/cli/src/mcp/knowledge/curriculum/`.
- **Built outputs.** `agents.spec.ts`, `init.spec.ts`'s spawned case, `tour-canvas.spec.ts` and the `mcp-solutions-*.spec.ts` files call `requireFreshBundle()` (`cli/__tests__/fresh-bundle.ts`) or read `packages/cli/dist/docs`: run `pnpm -C packages/cli build` first (every CLI build runs `generate:knowledge`, `packages/cli/package.json:45`, `:48`). `pnpm run check:examples` / `fmt:examples` / `smoke:examples` (root `package.json:24-26`) run the real entry `node packages/cli/bin/cli.js`: build first. A skipped spawned test is not a pass.
- **Generated metadata.** `lang/completion/metadata/controllers.generated.ts` (`export const CONTROLLERS: ControllerMetadata[]`, `:29`) and `operations.generated.ts` (`export const OPERATIONS: OperationMetadata[]`, `:31`) are gitignored and rebuilt by `pnpm build`; tests import them, nobody edits them. No grammar change: no `pnpm langium:generate`.
- **Language tests**: read `specs/TESTING_GUIDE.md` once before the first test. `createTestContext()` in `beforeAll` (`lang/__tests__/test-helpers.ts`), `ctx.parse(text)` → a document whose `parseResult.lexerErrors` / `parserErrors` are checked (the pattern of `lang/completion/__tests__/timeline-events.spec.ts:146-158`). Complete programs from disk go through `checkFiles(filePaths, options?) => Effect<readonly CheckFileResult[], never>` (`lang/compiler/pipeline/check.ts:91`; `CheckFileResult { file; diagnostics }` `:68-73`) with `Effect.runPromise`, one after another (shared services). Compiled JSON comes from `compileWithMap` (`lang/compiler/pipeline.ts:265`) normalised with `normaliseIds(value: unknown): Json` (`lang/compiler/__tests__/config-baseline.ts:25`; UUID-shaped strings → `"<id>"`).
- **Markdown reads** normalise `\r\n?` to `\n` before slicing (spec "Edge cases", Windows checkout). Temp dirs use `fs.mkdtempSync(path.join(os.tmpdir(), …))` and `path.join`; no absolute path reaches an assertion on compiled JSON.
- **stdout**: no task adds `console.log` / `process.stdout` to any `packages/cli/src` module. `console.info` in a spec (for the measurements the compliance step records) is fine.
- **Frozen in this phase** (spec non-goals; SC-022 measures it): every `packages/language/src` and `packages/cli/src` source module except `cli/mcp/instructions.ts`, `cli/mcp/prompts.ts`, `cli/mcp/brief/tree.ts`, `cli/mcp/evals/assert.ts` and the curriculum Markdown; all of `packages/extension/src`; `STARTERS` (`lang/starters/starters.ts:33`, stays 4); `TREE_VERSION` (`cli/mcp/brief/tree.ts:9`, stays 2); the `controllers` reference chunk and its overlays (`cur/controllers/*.md`); `examples/canvas-globe/**` (phase 4's; FR-009 keeps it as is); every `packages/*/src/**/__fixtures__` golden except the two named in T027.
- **Where this list departs from plan.md's wording** (each checked this session):
  1. **Operation ranking.** `packages/cli/scripts/operation-ranking.json` is compared with a fresh `rankOperations()` in `cli/__tests__/mcp-knowledge.spec.ts:873-874`, and `rankOperations` counts call sites over the `check:examples` corpus (`packages/cli/scripts/rank-operations.ts:4-6`, `:52-57`: `examples/**/*.eligian`, the tour included). The tour beats add `addController` and `animateParameter` calls, so the committed ranking goes stale, as it did in phase 4 (`phase-4-shaders/tasks.md` "Defects found", T032 ruling). T027 regenerates it with `pnpm -C packages/cli rank:operations` (`packages/cli/package.json:50`). The file is outside `packages/*/src`, so SC-022's footprint is unaffected.
  2. **One task per chunk for the four new curriculum chunks**, [P], with a per-task generator run into the task's own scratch directory (`tsx scripts/generate-knowledge.ts --out <dir>`, `packages/cli/package.json:48`; `generateKnowledge` writes only into `outDir`, `scripts/generate-knowledge.ts:1186-1238`), so parallel tasks never write the same `dist/docs`.
  3. **The §8.1.2 JSON and the tour config golden are produced by a throw-away script inside `packages/language/`** (not the session scratchpad: a script outside the repo cannot resolve `effect` or the workspace sources). The script is deleted in the same task; `git status --porcelain` must not list it.
  4. **`mcp-brief-adopt.spec.ts`** derives the tour's host facts from `tour.eligian`; phase 3 made a declared renderer a `renderers` fact and a canvas row (`cli/__tests__/mcp-brief-adopt.spec.ts:293-313`). T027 runs it and updates only the assertions the tour's new `renderer Orbit` changes (SC-017 names it).

### Reused code (verified this session; cite, do not rebuild)

Verified 2026-12-21 by Read / Grep on the working tree (`1b52140` + the untracked phase directory).

| What | Where |
| --- | --- |
| `NAMED_KIND_DIRS` `:156-160`; `chunkFile(entry: Pick<IndexEntry, 'id' \| 'kind'>): string` `:168-172`; `DOCS_POINTER` `:174-175`; `BY_NAME` `:180`; `namesOf(index, kind)` `:183-189`; `agentsMdBlock(index: readonly IndexEntry[]): string` `:194-219` (per-chunk `- ${id}: ${title} (${chunkFile})` lines `:195-197`; `Operations (generated/operations/<name>.md; overview: operations-index): …` `:213`; `Examples (generated/examples/<id>.md): …` `:215`) | `cli/mcp/instructions.ts` |
| `TOOL` `:16-26`; `DOC` `:28-34` (five ids); `text(idea)` with fourteen steps `:36-54` (step 7 layout and CSS, step 8 "Write the timelines one view at a time"); `NEW_PRESENTATION` `:57-66` (`docIds: Object.values(DOC)`); header comment "(fourteen steps)" `:3` | `cli/mcp/prompts.ts` |
| `TREE_VERSION = 2` `:9`; H4 `docs: ['host-modules-contract']`, `since: 2` (block `:768-780`) | `cli/mcp/brief/tree.ts` |
| `Str`, `Strings`, `opt = Schema.optionalKey` `:107-110`; `'source.extensions': { module: Str, operations: Schema.Array(Schema.Struct({ name: Str, params: opt(Str) })) }` `:159-162`; `strs(a, key): readonly string[] \| undefined` `:302-305`; the evaluator `:1176-1194` (block regex, `verdict(problems, 'extensions "<module>" declares every operation')`) | `cli/mcp/evals/assert.ts` |
| `describe('source.extensions')` `:918-953` (`project()` writes `extensions "./host.ts" {\n  operation score(answer:  string)\n  function formatPrice\n}\n`; `evaluate(inputOf(configOf({}), { projectDir: dir }), …)`) | `cli/__tests__/mcp-evals-assert.spec.ts` |
| `FR_039_CHUNKS` `:494-531`; `CURRICULUM` `:9`; `PROBE_ASSETS` `:10`; `readText` `:43`; `wordCount` `:119`; `STARTERS` length 4 `:221`; "ships the FR-039 chunks" counts `{ orientation: 5, mapping: 11, runtime: 5, workflow: 9 }` `:664`; "curriculum bodies are 300–1500 words" `:723-732`; `mapChunks` `toHaveLength(12)` `:757`; probe snapshots `./__snapshots__/probes/${chunk}-${i + 1}.json.snap` `:766-768`; operation ranking `:873-874` | `cli/__tests__/mcp-knowledge.spec.ts` |
| `beforeAll`: `generateKnowledge({ outDir: docsRoot })`, `index`, `knowledge = await Effect.runPromise(loadKnowledge(docsRoot))` `:56-62`; `call(params)` through `handle` `:49` | `cli/__tests__/mcp-docs.spec.ts` |
| `describe('docs and facts (FR-004)')` `DOCS` table `:505-530`; `it('every docs id is in the generated index.json')` `:567` | `cli/__tests__/brief-tree.spec.ts` |
| `it('≤ 8192 bytes')` `:533-536`; `it('every non-operation, non-example id with title and path')` `:548-557`; `it('every operation and example by name')` `:559-569` | `cli/__tests__/agents.spec.ts` |
| `describe('agentsMdBlock')` `:240-331` (fixture index `:252-261`; per-chunk line expectations `:285-291`; `it('the block over the generated index is ≤ 8192 bytes')` `:319-324`) | `cli/__tests__/mcp-instructions.spec.ts` |
| "names only existing doc ids and tools, from one source" `:56-79`; "has fourteen numbered steps in order" `:81-108`; "is at most 4,096 chars without the idea" `:118-122` | `cli/__tests__/mcp-prompts.spec.ts` |
| `CASE_IDS` (roadmap order, 14) `:107-122`; `COVERAGE: Readonly<Record<CaseId, readonly CoverageRow[]>>` `:166`; `STORYBOARD_ROWS` `:151-158`; `describe('the 14 eval cases')` `:468`, `it('exactly the 14 ids of §6.2')` `:479`; "removing any assertion leaves a gap" loop `:562-570`; `it('exactly the 12 cases without start/ have brief.md')` `:608-612`; brief fixture `parses` compares `parsed.brief.idea` with the case prompt | `cli/__tests__/eval-cases.spec.ts` |
| `CASES_DIR`, `SOLUTIONS`, `CASE_IDS` (read from `evals/mcp/cases/*.json`) `:26-37`; `SOLUTION_PARTS` `:43-56` (part 1 `['audio-lyrics']`) | `cli/__tests__/mcp-solutions-harness.ts` |
| `it('the solution count is 14, …')` `:21-31` | `cli/__tests__/mcp-solutions-1.spec.ts` |
| `it('twelve cases have a brief fixture')` `:34-36` | `cli/__tests__/mcp-solutions-brief.spec.ts` |
| `describe('parseHarnessArgs')` `:62-` (`parseHarnessArgs(['--case', 'nope'], KNOWN)` returns a string `:111`) | `cli/__tests__/evals-harness.spec.ts` |
| `runInit` unknown template → `{ output: "Unknown template '<t>'. Use one of: <names>", exitCode: 2 }` `:55-62`; in-process case `it('rejects an unknown template')` `cli/__tests__/init.spec.ts:91` | `cli/init.ts` |
| `ScenarioStep` (`seek`, `click`, `key`, `navigate`, `wait`, `snapshot`) `:18-25`; `Assertion` (`after`, `selector`, `hasClass`, `notHasClass`, `text`, `visible`, `controllers: Array<string>`, `timeline`, `position`, …) `:31-60`; `Scenario { steps; assertions? }` `:63-66` | `cli/smoke/scenario.ts` |
| the `host-module` case (model), its scenario and brief fixture (`- tree: 1`) | `evals/mcp/cases/host-module.json`, `host-module.scenario.json`, `host-module/brief.md` |
| the `host-module` reference solution (`STORYBOARD.md`, `host.ts`, `layout.html`, `main.eligian`, `styles.css`) | `cli/__tests__/__fixtures__/mcp-solutions/host-module/` |
| `describe('extension snippets …')` `:124-158` (`expand` `:139-145`; `test.each` "expands to code the grammar accepts" `:147-158`) | `lang/completion/__tests__/timeline-events.spec.ts` |
| seven snippets: `Action`, `Endable action`, `Event action`, `Timeline`, `Chapter timeline`, `Languages block`, `Library` | `ext/snippets/eligian.json` |
| the §1 example (renderer `Globe`, `init` with CanvasController + two PinnedLabelControllers, `animateParameter("globe", "rotation", 0, 360)`, `import globeFrag from "./globe.frag"`) | `examples/canvas-globe/main.eligian:12-34` |
| `extensions "./host.js"` inside `// @mcp-example extensions-declaration` … `// @mcp-end` `:41-46`; chapter header comment `:721-729` ("controllers (nine of them)" `:724`); `timeline "Engine Reach"` `:731`; `on enter` / `on leave` `:737-757`; `sequence each [ clearSpots() ]` `:760`; beat 6 `:806-813` ("one of nine" `:808`, callout `:810`); beat 8 `:824-832`; beat 9 recap `:834-840` | `tour/tour.eligian` |
| `operations`, `controllers = {}`, `functions` exports (no `renderers`) | `tour/host.js:1-13` |
| `#c5-fx-ctrl` with nine `span.fx-chip` (short names) `:594-598` | `tour/layout.html` |
| beat map `#c5-code-overview, #c5-fx-doors { --beat: 1; }` … `#c5-code-recap, #c5-fx-done { --beat: 9; }` `:1706-1714` | `tour/tour.css` |
| `beatsFromProgram` (a `revealBlock` starts the next beat, a `demo` joins it) `:20-36` | `cli/__tests__/tour-beat-map.spec.ts` |
| `compileForBaseline(file: string): Promise<string \| undefined>` `:37-44`; `normaliseIds` `:25-35` | `lang/compiler/__tests__/config-baseline.ts` |
| `describe('config baseline')` `it.each(BASELINES)` `:160-171` | `lang/compiler/__tests__/origin.spec.ts` |
| `describe('the tour unchanged')` (deep-equals `normalizeBaseline(result, root)` with `tour-baseline/<file>.json`) `:332-346`; files `check.json`, `compile.json`, `fmt.json`, `smoke.json` | `cli/__tests__/mcp-brief-additions.spec.ts`, `cli/__tests__/__fixtures__/mcp/brief/tour-baseline/` |
| `rank:operations` script `:50`; `generate:knowledge` `:48` | `packages/cli/package.json` |
| `**Version**: 1.8.0` `:3`; Reserved keywords `:203`; `- **Import keywords**` `:217`; `#### 3.2.2` `:406`; `#### 3.2.5 Extensions Import: host operations, controllers and functions` `:537`; `### 3.3 Library Import Statements` `:586`; `### 3.5 The \`init\` Block` `:941`; `**Setup belongs in \`init\`**` `:1007`; `### 8.1.1 Controller Operations` `:2595`; `- **Label ID autocomplete**` `:2685`; `### 8.2 Variable Declarations` `:2688`; grammar summary `EligianFile     :=` `:3648`; Appendix C row `| 1.8.0 |` `:3742` | `LANGUAGE_SPEC.md` |

---

## Group 1 — Spec amendments (sequential)

### T001 Apply plan amendments A-1 to A-5 to spec.md

- **File**: `specs/060-canvas-rendering/phase-5-docs-reach/spec.md` (edit by string match).
- **Why**: plan "Spec amendments required before tasks.md (gate)"; the build stage's compliance check reads FR / SC text verbatim. spec.md does not have them yet (SC-008 still names `mcp-search.spec.ts`, spec.md:153).
- **Edits**, each exactly as plan.md states it:
  - **A-1** (SC-008, C-1): "In `packages/cli/src/__tests__/mcp-search.spec.ts` (added cases, `searchIndex(knowledge, query, 8)` over the generated docs, `mcp/knowledge/search.ts:89`)" → "In `packages/cli/src/__tests__/mcp-docs.spec.ts` (added cases over the docs its `beforeAll` generates and loads, `mcp-docs.spec.ts:56-62`; `searchIndex(knowledge, query, 8)`, `mcp/knowledge/search.ts:89`)"; "(an `mcp-docs` case or the same file)" → "(a case in the same file, through `handle`)". In the New components "Tests (changed)" row, `mcp-search.spec.ts` → `mcp-docs.spec.ts`.
  - **A-2** (C-2): New components gains the rows "Existing chunks (FR-012) | cli | `packages/cli/src/mcp/knowledge/curriculum/{map-imports-and-assets,what-is-eligian,assets-and-host-modules,host-modules-contract}.md` | text" and "Brief tree (FR-012) | cli | `packages/cli/src/mcp/brief/tree.ts` | H4 `docs` + two ids; no question, `TREE_VERSION` 2". The "Tests (changed)" row adds `init.spec.ts` (SC-012), `mcp-docs.spec.ts` (A-1), `origin.spec.ts` (unchanged code; its tour golden changes, A-4) and the goldens `__fixtures__/mcp/brief/tour-baseline/compile.json` and `language/src/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json`, and changes "`brief-tree.spec.ts` (unchanged code, new ids)" to "`brief-tree.spec.ts` (two `DOCS` rows for H4)".
  - **A-3** (SC-017, C-3): "re-captured with `packages/cli/scripts/capture-tour-baseline.ts` only if its compared values change" → "updated to the values `mcp-brief-additions.spec.ts` reports for the changed tour (the capture script refuses on a tree past `5e47ea9`, `capture-tour-baseline.ts:127-135`), as phase 2 did in `42f9de1`".
  - **A-4** (SC-017, C-4): SC-017's list of tour-reading tests gains "`packages/language/src/compiler/__tests__/origin.spec.ts` "config baseline" (its committed tour config, rewritten for the tour alone through `compileForBaseline`, `config-baseline.ts:36-44`; no other golden added)".
  - **A-5** (SC-024, C-5): after "the effect pane has eleven chips (counted in `layout.html`)" insert ", each with a `data-controller` attribute naming its controller; the sorted list of those names equals `CONTROLLERS`'s sorted names". Keep the count assertion as written.
  - Also, per this list's departure 1: the New components "Tests (changed)" row gains "`packages/cli/scripts/operation-ranking.json` (regenerated, `rank:operations`; outside `src`)".
  - "Review notes" gains one bullet per amendment: "A-<n> (plan C-<m>, 2026-12-21): <one line>".
- **Verify**: `grep -n "mcp-search.spec.ts" specs/060-canvas-rendering/phase-5-docs-reach/spec.md` prints nothing; `grep -c "A-[1-5] (plan C-" specs/060-canvas-rendering/phase-5-docs-reach/spec.md` prints 5; `grep -n "data-controller" specs/060-canvas-rendering/phase-5-docs-reach/spec.md` finds SC-024.

---

## Group 2 — The AGENTS.md index, one line per kind (sequential; FR-013, SC-010)

### T002 Rewrite `agentsMdBlock`'s index as one line per kind

- **Files**: edit `cli/mcp/instructions.ts`, `cli/__tests__/mcp-instructions.spec.ts`, `cli/__tests__/agents.spec.ts`.
- **Failing tests first**:
  - `mcp-instructions.spec.ts`, `describe('agentsMdBlock')`: rename the first `it` (`:263`) to `'lists every kind on one line after its path pattern; names node_modules/eligian/dist/docs/ once'`. Replace the four per-chunk `expect(lines).toContain('- …')` assertions (`:286-291`) with:
    - `expect(lines).toContain('Curriculum (curriculum/<id>.md): map-timelines, storyboard')`
    - `expect(lines).toContain('Reference (generated/<id>.md): config-shape')`
    - `expect(lines).toContain('Starters (generated/starters/<name>.md): blank')`
    - `for (const id of ['config-shape', 'map-timelines', 'starter/blank', 'storyboard']) expect(block).not.toMatch(new RegExp(\`^- ${id.replace('/', '\\/')}: \`, 'm'))`
    - keep `expect(block).not.toMatch(/^- (operation|example)\//m)` and the two `Operations (…)` / `Examples (…)` line assertions unchanged (byte-identical lines).
    - In `it('the block over the generated index is ≤ 8192 bytes')` add `console.info(\`AGENTS.md block over the generated index: ${bytes} bytes (${8192 - bytes} left)\`)` with `const bytes = Buffer.byteLength(agentsMdBlock(generated), 'utf8')`.
  - `agents.spec.ts`: replace `it('every non-operation, non-example id with title and path')` (`:548-557`) with `it("every non-operation, non-example id by name on its kind's line")`:
    - re-declare in the test `const LINE: Record<string, { label: string; pattern: string }> = { orientation: C, mapping: C, runtime: C, workflow: C, reference: { label: 'Reference', pattern: 'generated/<id>.md' }, starter: { label: 'Starters', pattern: 'generated/starters/<name>.md' } }` with `C = { label: 'Curriculum', pattern: 'curriculum/<id>.md' }`;
    - for every index entry whose kind is neither `operation` nor `example`: `const prefix = \`${LINE[entry.kind].label} (${LINE[entry.kind].pattern}): \``; `const line = lines.find(l => l.startsWith(prefix))`; expect it defined; `const name = entry.id.includes('/') ? entry.id.slice(entry.id.indexOf('/') + 1) : entry.id`; `expect(line!.slice(prefix.length).split(', '), entry.id).toContain(name)`; `expect(LINE[entry.kind].pattern.replace(/<id>|<name>/, name)).toBe(chunkFile(entry))`; `expect(fs.existsSync(path.join(DIST_DOCS, chunkFile(entry))), entry.id).toBe(true)`;
    - `expect(block).toContain('index.json')`;
    - add `it('no per-chunk index line')`: for every index entry, `expect(block).not.toMatch(new RegExp(\`^- ${escape(entry.id)}: \`, 'm'))` (`escape` = replace `[.*+?^${}()|[\]\\/]` with `\\$&`).
  - Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-instructions.spec.ts` (the new line assertions fail: the block still has `- <id>: <title> (<path>)` lines). `agents.spec.ts` needs the bundle: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/agents.spec.ts` (the new case fails).
- **Implement** (`cli/mcp/instructions.ts`, plan §1; exported signatures unchanged):
  - `import type { ChunkKind } from './knowledge/types.js'` if not already imported (`ChunkKind` is `'orientation' | 'mapping' | 'runtime' | 'workflow' | 'reference' | 'operation' | 'starter' | 'example'`, `mcp/knowledge/types.ts:7-15`).
  - `type IndexLine = 'Curriculum' | 'Reference' | 'Starters' | 'Operations' | 'Examples'`; `const LINE_OF: Readonly<Record<ChunkKind, IndexLine>>` mapping orientation / mapping / runtime / workflow → `Curriculum`, reference → `Reference`, starter → `Starters`, operation → `Operations`, example → `Examples` (a future `ChunkKind` then fails `tsc`).
  - `const INDEX_LINES: readonly { readonly line: IndexLine; readonly pattern: string }[]` in block order: `Curriculum` / `curriculum/<id>.md`; `Reference` / `generated/<id>.md`; `Starters` / `generated/starters/<name>.md`; `Operations` / `generated/operations/<name>.md; overview: operations-index`; `Examples` / `generated/examples/<id>.md`.
  - Generalise `namesOf(index, line: IndexLine)`: the entries with `LINE_OF[entry.kind] === line`, each as the id after its first `/` or the whole id, index order, joined by `', '`, `'none'` when empty.
  - The block: `…${DOCS_POINTER}\n\n` then one `${line} (${pattern}): ${namesOf(index, line)}` paragraph per `INDEX_LINES` entry, blank-line separated, then `\n\n<!-- eligian:end -->\n` as today. The `Operations (…)` and `Examples (…)` lines stay byte-identical to `:213`, `:215`.
  - Remove `BY_NAME` and `listed`; rewrite the JSDoc of `agentsMdBlock` (`:189-193`): "then the index: one line per kind, `<Label> (<path pattern>): <name>, …` (spec 060 phase 5 FR-013); titles and cards live in `index.json`".
- **Verify**: `pnpm check`; `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/mcp-instructions.spec.ts src/__tests__/agents.spec.ts` green; `node -e "console.log(Buffer.byteLength(require('fs').readFileSync('packages/cli/dist/docs/agents-block.md','utf8')))"` prints a number ≤ 8192 (plan §1 expects about 5,850 before the new chunks); record it.

---

## Group 3 — The eval assertion `source.extensions` gains `renderers` (sequential; FR-019, SC-013 assert half)

### T003 `renderers: opt(Strings)` in `source.extensions`

- **Files**: edit `cli/mcp/evals/assert.ts`, `cli/__tests__/mcp-evals-assert.spec.ts`.
- **Failing tests first** (`mcp-evals-assert.spec.ts`, inside `describe('source.extensions')`, `:918-953`; reuse its `tempProject`, `inputOf`, `configOf`, `evaluate`, `parseAssertions` imports):
  - `it('renderers: passes when declared')`: write `main.eligian` = `'extensions "./host.ts" {\n  renderer Globe\n}\n'`; `evaluate(inputOf(configOf({}), { projectDir: dir }), { kind: 'source.extensions', module: './host.ts', operations: [], renderers: ['Globe'] })` → `pass === true`; `detail` is `'extensions "./host.ts" declares every operation and renderer'`.
  - `it('renderers: fails naming the renderer')`: `main.eligian` = `'extensions "./host.ts" {\n  function formatPrice\n}\n'`; the same assertion → `pass === false`, `detail` contains `extensions "./host.ts" declares no renderer Globe`.
  - `it('renderers without operations is refused')`: `parseAssertions([{ kind: 'source.extensions', module: './host.ts', renderers: ['Globe'] }]).ok === false`.
  - `it('a misspelt renderer key is refused')`: `parseAssertions([{ kind: 'source.extensions', module: './host.ts', operations: [], renderer: ['Globe'] }]).ok === false` (strict schema, `STRICT` `assert.ts:195`).
  - `it('without renderers the pass message is unchanged')` (passes before the change): the existing `project()` + `{ kind, module: './host.ts', operations: [{ name: 'score', params: 'answer: string' }] }` → `detail === 'extensions "./host.ts" declares every operation'`.
  - Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-evals-assert.spec.ts -t "source.extensions"` (the first two fail: `renderers` is an excess key today, so `evaluate` / the schema refuse it or ignore it).
- **Implement** (plan §5): in `PARAMETERS` add `renderers: opt(Strings)` to `'source.extensions'` (`:159-162`), `operations` stays required. In the evaluator (`:1176-1194`), after `problems`: `const renderers = strs(a, 'renderers') ?? []`; `rendererProblems = renderers.filter(name => !new RegExp(\`\\brenderer\\s+${escapeRegExp(name)}\\b\`).test(block[1])).map(name => \`extensions "${module}" declares no renderer ${name}\`)`; return `verdict([...problems, ...rendererProblems], renderers.length === 0 ? \`extensions "${module}" declares every operation\` : \`extensions "${module}" declares every operation and renderer\`)`. No new helper (`strs` `:302`, `escapeRegExp` already used at `:1179`).
- **Verify**: `pnpm check`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-evals-assert.spec.ts` green (all existing cases unchanged); `pnpm effect:check:cli` 0 errors / 0 warnings.

---

## Group 4 — Curriculum: the failing tests (sequential; FR-011, FR-012, SC-007, SC-008, SC-009)

### T004 `mcp-knowledge.spec.ts`: the four chunks, their terms and the FR-012 pointers

- **File**: edit `cli/__tests__/mcp-knowledge.spec.ts`.
- **Failing tests**:
  - `FR_039_CHUNKS` (`:494-531`) gains, under a comment `// Spec 060 phase 5 FR-011: canvas rendering`, `'map-canvas-rendering': 'mapping'`, `'map-pinned-labels': 'mapping'`, `'map-frame-parameters': 'mapping'`, `'map-shaders': 'mapping'`.
  - "ships the FR-039 chunks" (`:664`): `{ orientation: 5, mapping: 15, runtime: 5, workflow: 9 }`.
  - probes (`:757`): `expect(mapChunks).toHaveLength(16)`.
  - New `it('map-shaders probe compiles to a template reference', async () => …)` in `describe('probes')`: `fs.readFileSync(path.join(await generatedDocs(), 'curriculum', 'map-shaders.md'), 'utf8')` contains `"template:shader/probe.frag"`; timeout 120_000.
  - New `const CANVAS_CHUNK_TERMS: readonly (readonly [string, readonly string[]])[]` and `describe('canvas chunks (spec 060 phase 5 FR-011)')` with `it.each(CANVAS_CHUNK_TERMS)('%s teaches what FR-011 lists', (id, terms) => …)`: `readText(path.join(CURRICULUM, \`${id}.md\`))` contains every term. Rows (plan "Test plan" FR-011 row):
    - `map-canvas-rendering`: `renderers`, `init`, `rendererOptions`, `context.options`, `stand-in`, `eligian dev`, `canvas-controller-in-timeline`;
    - `map-pinned-labels`: `descendant`, `margin`, `translationKey`, `locales`, `invalid-pinned-label-anchor`, `project`;
    - `map-frame-parameters`: `unknown-parameter-target`, `animate-parameter-placement`, `animate-parameter-in-end`, `animate-parameter-open-range`, `LottieController`;
    - `map-shaders`: `template:shader/`, `shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`, `.templates.json`, `eligius-E001`.
  - New `describe('FR-012 pointers in existing chunks')`:
    - `it('each names renderers and map-canvas-rendering')`: for `map-imports-and-assets.md`, `what-is-eligian.md`, `assets-and-host-modules.md`: the text contains `renderer`; for those three plus `host-modules-contract.md`: contains `map-canvas-rendering`.
    - `it('host-modules-contract Renderers section names the four chunks')`: the slice of `host-modules-contract.md` from the line `## Renderers` to the next line starting `## ` contains `map-canvas-rendering`, `map-pinned-labels`, `map-frame-parameters`, `map-shaders`.
    - `it('the Yes line names a canvas (a renderer)')`: the line of `assets-and-host-modules.md` starting `- **Yes**:` contains `canvas` and `(a renderer)`.
    - `it('map-imports-and-assets has a shader row')`: some line of `map-imports-and-assets.md` starting `|` contains `.frag` and `template:`.
- **Run red**: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "canvas chunks|FR-012 pointers|ships the FR-039|map-shaders probe"`; the cases fail on the missing files / text (ENOENT for the new chunks counts as the expected red).

### T005 `mcp-docs.spec.ts`: the four chunks by query and by id

- **File**: edit `cli/__tests__/mcp-docs.spec.ts` (A-1; its `beforeAll` already generates and loads the docs, `:56-62`).
- **Failing tests**: import `searchIndex` from `../mcp/knowledge/search.js` (`searchIndex(knowledge, query: string, limit?: number): SearchHit[]`, `mcp/knowledge/search.ts:89`). Inside `describe('eligian_docs')`:
  - `describe('canvas chunks by query (spec 060 phase 5 SC-008)')` with `it.each([['canvas renderer', 'map-canvas-rendering'], ['pinned label anchor', 'map-pinned-labels'], ['animateParameter easing', 'map-frame-parameters'], ['shader frag template', 'map-shaders']])('%s → %s in the first 3', (query, id) => expect(searchIndex(knowledge, query, 8).slice(0, 3).map(hit => hit.id)).toContain(id))`.
  - `it('ids map-canvas-rendering, detail: true returns the body')`: `const payload = await call({ ids: ['map-canvas-rendering'], detail: true })`; `JSON.stringify(payload)` contains `CanvasController` and `renderer Globe` (text the chunk body carries, T007).
- **Run red**: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-docs.spec.ts -t "canvas"` (the ids are not in the index).

---

## Group 5 — Curriculum: the four new chunks (parallel; new files only; FR-011)

Shared rules for T006–T009 (plan §3; C-11):
- Frontmatter exactly like the existing chunks (open `cur/map-imports-and-assets.md` for the shape): `id`, `title`, `kind: mapping`, `use_cases` (list), `see` (list of ids), `card` (≤ 120 words). Body 300–1500 words (`wordCount` = whitespace-split, `mcp-knowledge.spec.ts:119`).
- Search tokens: `tokenize` lower-cases and splits on non-alphanumerics and camelCase with no stemming (`mcp/knowledge/search.ts:24-31`), so the title and `use_cases` carry the exact singular query words of T005.
- Every probe is a fenced block opening with ```` ```eligian probe ```` that compiles next to `cur/probe-assets/` (`probe-layout.html`: `#panel` contains `#box`; `probe.css`); use `styles "./probe.css"` and `layout "./probe-layout.html"`; declare `extensions "./host.ts" { renderer Globe }` (no file needed; the overlays `cur/controllers/CanvasController.md:18-23` do the same) and include a `timeline`. Only claims from the installed `node_modules/eligius/README.md` (sections cited in plan.md header) or phases 1–4's FR / code.
- **Verify for each task** (own scratch dir, so parallel runs do not collide): `pnpm -C packages/cli exec tsx scripts/generate-knowledge.ts --out "$TMPDIR/phase5-<id>"` exits 0 (a broken probe throws with its reason, `generate-knowledge.ts:238-242`; if the failure names another chunk of this group, re-run after that task finishes — only this chunk's probe must compile), then `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "<id> teaches"` green; `pnpm check`.

### T006 [P] `map-shaders` and the probe shader

- **Files**: create `cur/probe-assets/probe.frag` (two lines: `precision mediump float;` and `void main() { gl_FragColor = vec4(1.0); }`) and `cur/map-shaders.md`.
- Title "Shader imports: GLSL files as renderer templates"; `use_cases` ⊇ "shader frag template", "import a .frag, .vert or .glsl file", "fragment shader in rendererOptions"; `see`: `map-canvas-rendering`, `map-imports-and-assets`.
- Body: the `shader` asset type (`.frag`, `.vert`, `.glsl`, or `as shader`); `@name` compiles to `"template:shader/<path>"` (path relative to the importing program's directory, POSIX, leading `..` kept); allowed only inside the `rendererOptions` object of `addController("CanvasController", …)` at any depth; codes `shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`; every runtime registers the templates (`--bundle`, `eligian dev`, `eligian smoke`, the preview); plain `eligian compile -o <file>` writes `<out>.templates.json`; `eligian_compile` returns `templates`; a misspelt literal `"template:…"` is `eligius-E001`.
- Probe: `import probeFrag from "./probe.frag"` + `init [ selectElement("#panel") addController("CanvasController", "Globe", "globe", { fragmentShader: @probeFrag }) ]` + a timeline; its compiled JSON contains `"template:shader/probe.frag"`.

### T007 [P] `map-canvas-rendering`

- **File**: create `cur/map-canvas-rendering.md`.
- Title "Canvas rendering: a host renderer on a CanvasController"; `use_cases` ⊇ "canvas renderer", "draw a 2D or 3D scene on a canvas", "CanvasController"; `see`: `host-modules-contract`, `map-pinned-labels`, `map-frame-parameters`, `map-shaders`, `map-program-and-config`.
- Body: `renderer Globe` in `extensions` and `export const renderers = { Globe }`; the `IRenderer` members in short (`setup(context)`, `render(frame)`, `dispose()` as class methods; `contextType`), pointing to `host-modules-contract` for the full list; `addController("CanvasController", renderer, target?, rendererOptions?, maxPixelRatio?, renderWhenHidden?)`; attach in `init` and why (`engine.init()` waits for `setup`; a timeline action recreates the canvas on every loop and backward seek; `canvas-controller-in-timeline` with *Move to init*); the element's CSS width and height; `rendererOptions` → `context.options` (templates resolved, not sanitised); the untrusted preview's stand-in renderer that draws nothing; what `eligian smoke` sees (fake 2D / WebGL contexts: setup, parameters and projection run, nothing is drawn; look in `eligian dev`). The text must contain `renderer Globe` and `CanvasController` (T005).
- Probe: `extensions "./host.ts" { renderer Globe }` + `init [ selectElement("#panel") addController("CanvasController", "Globe", "globe", { speed: 2 }) ]` + a timeline with `at 0s..4s [ animateParameter("globe", "spin", 0, 1) ]`.

### T008 [P] `map-pinned-labels`

- **File**: create `cur/map-pinned-labels.md`.
- Title "Pinned labels: PinnedLabelController and anchors"; `use_cases` ⊇ "pinned label anchor", "pin a label to a 3D point", "label follows the canvas"; `see`: `map-canvas-rendering`, `map-locales-and-languages`.
- Body: `addController("PinnedLabelController", target, anchor, translationKey?)`; point anchor `[x, y, z]` (passed to the renderer's `project`) vs named anchor (`"ISS"`, resolved by the renderer; unknown → hidden, reported once at runtime); placement rule: the label is a descendant of the CanvasController's element with no positioned element in between; it is centred with a `transform`, so offsets go in CSS `margin`; `translationKey` and `locales` (checked as `unknown_label_id`); hidden when `project` returns false; `invalid-pinned-label-anchor`.
- Probe: canvas on `#panel`, `selectElement("#box") addController("PinnedLabelController", "globe", [0, 0, 0])`, and a second label `addController("PinnedLabelController", "globe", "ISS")` (both in `init`) + a timeline.

### T009 [P] `map-frame-parameters`

- **File**: create `cur/map-frame-parameters.md`.
- Title "Frame parameters: setParameter and animateParameter"; `use_cases` ⊇ "animateParameter easing", "ramp a renderer parameter over a timeline", "setParameter once"; `see`: `map-canvas-rendering`, `map-timeline-and-providers`.
- Body: `setParameter(target, parameter, value)`, `animateParameter(target, parameter, from, to, easing?)` (default `"linear"`); the 13 easings in this order: `linear`, `easeInQuad`, `easeOutQuad`, `easeInOutQuad`, `easeInCubic`, `easeOutCubic`, `easeInOutCubic`, `easeInSine`, `easeOutSine`, `easeInOutSine`, `easeInExpo`, `easeOutExpo`, `easeInOutExpo`; targets (`CanvasController`'s `target`, `LottieController`'s `target`), `unknown-parameter-target` (warning; a host may register one); placement (D6 + amendment): fine in a timeline action's start operations; `animate-parameter-in-end` (warning, use `setParameter`) in end lists and `on leave`; `animate-parameter-open-range` (warning) in `on enter`; `animate-parameter-placement` (error) in any `action` body, an event action and `init`; frames are not a DSL construct.
- Probe: canvas attached in `init`, a timeline with `on enter [ setParameter("globe", "spin", 0) ]` and `at 0s..4s [ animateParameter("globe", "spin", 0, 1, "easeInOutSine") ]`.

---

## Group 6 — Curriculum: existing chunks, the brief tree, snapshots (sequential; FR-011, FR-012)

### T010 FR-012 edits in four existing chunks

- **Files**: edit `cur/map-imports-and-assets.md`, `cur/what-is-eligian.md`, `cur/assets-and-host-modules.md`, `cur/host-modules-contract.md` (plan §3 "The FR-012 edits").
- **Edits**:
  - `map-imports-and-assets.md`: a table row (`:22-30`) for `import name from "./x.frag"` → "a shader: `@name` becomes `"template:shader/<path>"`, allowed only in a `CanvasController`'s `rendererOptions` (`map-shaders`)"; `/ as shader` in the `as …` row; at `:37` "operations, controllers, functions and renderers (`map-canvas-rendering`)".
  - `what-is-eligian.md:75`: "operations, controllers, functions and renderers", plus a pointer to `map-canvas-rendering`.
  - `assets-and-host-modules.md:58`: the same wording; the `- **Yes**:` line (`:60`) gains "a drawn or 3D scene on a canvas (a renderer); see `map-canvas-rendering`".
  - `host-modules-contract.md`, end of `## Renderers` (`:92-`): "Read next: `map-canvas-rendering`, `map-pinned-labels`, `map-frame-parameters`, `map-shaders`."
- Bodies stay 300–1500 words.
- **Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "FR-012 pointers|curriculum bodies"` green.

### T011 H4's docs name the canvas chunks

- **Files**: edit `cli/__tests__/brief-tree.spec.ts`, then `cli/mcp/brief/tree.ts`.
- **Failing test first**: `DOCS` (`brief-tree.spec.ts:505-530`) gains `['H4', 'map-canvas-rendering']` and `['H4', 'map-pinned-labels']` (C-8). Run red: `pnpm -C packages/cli exec vitest run src/__tests__/brief-tree.spec.ts -t "H4 docs"`.
- **Implement**: H4 (`tree.ts:768-780`) `docs: ['host-modules-contract', 'map-canvas-rendering', 'map-pinned-labels']`. Nothing else in the question changes; `TREE_VERSION` stays 2.
- **Verify**: `pnpm -C packages/cli exec vitest run src/__tests__/brief-tree.spec.ts` green (incl. `it('every docs id is in the generated index.json')` `:567` and the existing `TREE_VERSION` assertion).

### T012 Probe snapshots and the curriculum suite

- **Files**: new `cli/__tests__/__snapshots__/probes/map-{canvas-rendering,pinned-labels,frame-parameters,shaders}-<n>.json.snap` (written by the run, C-10).
- **Steps**:
  - Run locally **without** `CI=true` (Vitest refuses to write new snapshots under CI): `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts`. It writes the new probe snapshots; run it a second time: green with no write.
  - Check: `grep -l "template:shader/probe.frag" packages/cli/src/__tests__/__snapshots__/probes/map-shaders-*.json.snap` lists at least one file; `git status --porcelain -- packages/cli/src/__tests__/__snapshots__` lists only the new `map-{canvas-rendering,pinned-labels,frame-parameters,shaders}-*` files (no existing snapshot rewritten).
  - `pnpm -C packages/cli build`, then `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts src/__tests__/mcp-docs.spec.ts src/__tests__/agents.spec.ts src/__tests__/mcp-instructions.spec.ts src/__tests__/brief-tree.spec.ts src/__tests__/package-bin.spec.ts` green (package-bin lists every curriculum `*.md` into the expected tarball, plan "Build integration").
  - Record the `console.info` byte count of the AGENTS.md block (SC-010) with the four chunks in.
- If an SC-008 query misses the first three: adjust only the chunk's title / `use_cases` (C-11), never the query or `search.ts`.

---

## Group 7 — The `new-presentation` prompt's host-module step (sequential; FR-014, SC-011)

### T013 Step 8: write the host module before the timelines

- **Files**: edit `cli/__tests__/mcp-prompts.spec.ts`, then `cli/mcp/prompts.ts`.
- **Failing tests first** (`mcp-prompts.spec.ts`):
  - "names only existing doc ids and tools, from one source" (`:56-79`): `docIds` `toEqual(['interview', 'storyboard', 'decisions', 'project-layout', 'runtime-state-pitfalls', 'host-modules-contract', 'map-canvas-rendering', 'map-pinned-labels'])` (the `beforeAll` generates a fresh index, `:44-50`, so the ids must exist).
  - Rename "has fourteen numbered steps in order" to "has fifteen numbered steps in order": `[1, …, 15]`; `numbered[6].line` contains `Write the layout and the CSS`; `numbered[7].line` contains `host-modules-contract`, `map-canvas-rendering`, `map-pinned-labels`, `H1` and `extensions`; `numbered[8].line` contains `Write the timelines`; the `last` assertions move from `numbered[13]` to `numbered[14]`; every other assertion unchanged.
  - Run red: `pnpm -C packages/cli exec vitest run src/__tests__/mcp-prompts.spec.ts`.
- **Implement** (plan §2): `DOC` gains `hostModulesContract: 'host-modules-contract'`, `mapCanvasRendering: 'map-canvas-rendering'`, `mapPinnedLabels: 'map-pinned-labels'` (after the five, so `Object.values(DOC)` gives the order above). Insert after step 7: ``8. If the brief lists custom code (H1 is not \`none\`), write the host module and its \`extensions\` block now, before the timelines that call it; read "${DOC.hostModulesContract}" with \`${TOOL.docs}\` first, and for a canvas also "${DOC.mapCanvasRendering}" and "${DOC.mapPinnedLabels}" (the renderer, the \`init\` block that attaches it, the pinned labels).`` Renumber the old 8–14 to 9–15; the header comment `:3` says "(fifteen steps)". `ADD_DOC` / `ADD_TO_PRESENTATION` unchanged; no new `TOOL`.
- **Verify**: `pnpm check`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-prompts.spec.ts` green, and record the printed "new-presentation prompt text without the idea: <n> chars" (≤ 4096); `pnpm effect:check:cli` 0 / 0.

---

## Group 8 — The eval case `canvas-labels`: counts and coverage, failing first (sequential; FR-019, FR-020, SC-013–SC-015)

The case facts every task of Groups 8–10 uses (plan §6; R-7): id `canvas-labels`; entry `main.eligian`; host file `host.ts` next to it; renderer `Globe` (canvas 2D, `contextType = '2d'`, no third-party packages); one timeline `globe` of 10 s animating `Globe`'s `rotation` from 0 to 360; canvas element `#globe` (CSS 640 × 480); label `#label-iss` inside `#globe`, pinned to the named anchor `ISS`; the canvas attached once, before the timeline starts (in `init`).

### T014 The case lists, counts and coverage rows

- **Files**: edit `cli/__tests__/eval-cases.spec.ts`, `cli/__tests__/mcp-solutions-harness.ts`, `cli/__tests__/mcp-solutions-1.spec.ts`, `cli/__tests__/mcp-solutions-brief.spec.ts`, `cli/__tests__/evals-harness.spec.ts`.
- **Edits (tests that go red until Group 9)**:
  - `eval-cases.spec.ts`: `CASE_IDS` (`:107-122`) appends `'canvas-labels'`; the comments "cases 1–14" (`:106`), "Plan F2, for all 14 cases" (`:165`) and the file header (`:3`) say 15; `describe('the 14 eval cases')` → `'the 15 eval cases'`, `it('exactly the 14 ids of §6.2')` → `'exactly the 15 ids'`; `it('exactly the 12 cases without start/ have brief.md')` → 13 (title and `toHaveLength(13)`, `:608-612`). `COVERAGE['canvas-labels']` (C-13), one row per assertion of T015: `{ item: 'renderer Globe declared in extensions "./host.ts"', requires: [{ kind: 'source.extensions', module: './host.ts', renderers: ['Globe'] }] }`, `{ item: 'host.ts exists', requires: [{ kind: 'files.exist', paths: ['host.ts'] }] }`, `{ item: 'CanvasController and PinnedLabelController', requires: [{ kind: 'controllers.used', all: ['CanvasController', 'PinnedLabelController'] }] }`, `{ item: 'animateParameter drives the renderer', requires: [{ kind: 'operations.used', all: ['animateParameter'] }] }`, `{ item: 'an init block', requires: [{ kind: 'source.blocks', keyword: 'init' }] }`, `{ item: 'one timeline', requires: [{ kind: 'timelines.count', equals: 1 }] }`, `...STORYBOARD_ROWS`. New `it('canvas-labels pins Globe, contextType 2d, animateParameter, both controllers')`: the prompt contains `Globe`, `host.ts`, `contextType`, `2d`, `no third-party`, `rotation`, `#globe`, `#label-iss`; `assertions.some(a => covers(a, { kind: 'source.extensions', renderers: ['Globe'] }))`, the same for `{ kind: 'operations.used', all: ['animateParameter'] }` and `{ kind: 'controllers.used', all: ['CanvasController', 'PinnedLabelController'] }`.
  - `mcp-solutions-harness.ts`: `SOLUTION_PARTS[0]` = `['audio-lyrics', 'canvas-labels']` (plan §6: part 1 holds the fewest).
  - `mcp-solutions-1.spec.ts`: `it('the solution count is 15, …')`, `toHaveLength(15)`.
  - `mcp-solutions-brief.spec.ts`: `it('thirteen cases have a brief fixture')`, `toHaveLength(13)`.
  - `evals-harness.spec.ts`: import `CASE_IDS` from `./mcp-solutions-harness.js`; `it('--case canvas-labels is a known case')`: `const args = parseHarnessArgs(['--case', 'canvas-labels'], CASE_IDS)`; `expect(typeof args).toBe('object')`; `expect(args).toMatchObject({ cases: ['canvas-labels'] })` (SC-015).
- **Run red**: `pnpm typecheck:tests` passes (the `Record<CaseId, …>` has its row); `pnpm -C packages/cli exec vitest run src/__tests__/eval-cases.spec.ts src/__tests__/evals-harness.spec.ts` fails on the missing case file (expected).

---

## Group 9 — The eval case files (parallel; new files only)

### T015 [P] Case, scenario and brief fixture

- **Files**: create `evals/mcp/cases/canvas-labels.json`, `evals/mcp/cases/canvas-labels.scenario.json`, `evals/mcp/cases/canvas-labels/brief.md`.
- `canvas-labels.json` (shape of `host-module.json`): `"id": "canvas-labels"`, `"entry": "main.eligian"`, `"model": "claude-sonnet-5-5"` (the pinned model of `eval-cases.spec.ts`), `"scenario": "canvas-labels.scenario.json"`. The `prompt` (Q4) states every case fact above in prose, including the literal phrases `contextType = '2d'`, `no third-party packages`, `host.ts`, `Globe`, `rotation`, `#globe`, `#label-iss`, `ISS`, and how visibility is judged (copy `host-module.json`'s last sentence). `assertions`, in this order: `{ "kind": "source.extensions", "module": "./host.ts", "operations": [], "renderers": ["Globe"] }`, `{ "kind": "files.exist", "paths": ["host.ts"] }`, `{ "kind": "controllers.used", "all": ["CanvasController", "PinnedLabelController"] }`, `{ "kind": "operations.used", "all": ["animateParameter"] }`, `{ "kind": "source.blocks", "keyword": "init" }`, `{ "kind": "timelines.count", "equals": 1 }`, `{ "kind": "storyboard.exists" }`, `{ "kind": "storyboard.beatsCovered" }`, `{ "kind": "beats.min", "n": "storyboard" }`.
- `canvas-labels.scenario.json`: steps `{ "snapshot": "start" }`, `{ "seek": 5 }`, `{ "snapshot": "mid" }`; assertions `{ "after": "start", "timeline": "globe" }`, `{ "after": "start", "selector": "#globe", "controllers": ["CanvasController"] }`, `{ "after": "start", "selector": "#label-iss", "controllers": ["PinnedLabelController"] }`, `{ "after": "mid", "selector": "#label-iss", "visible": true }`.
- `canvas-labels/brief.md`: a copy of `evals/mcp/cases/host-module/brief.md` with: `- tree: 2` (C-12: H4 is `since: 2`); the `>` idea line = the case prompt verbatim; R3 `main.eligian`; H1 `canvas` with a one-line detail; an H4 answer ("a globe turned by `rotation` 0→360 over the 10 s timeline; one label pinned at the named anchor ISS"); other answers adapted to the case (one timeline `globe`, no languages).
- **Verify**: `node -e "JSON.parse(require('fs').readFileSync('evals/mcp/cases/canvas-labels.json','utf8'))"` and the same for the scenario exit 0.

### T016 [P] Reference solution

- **Files**: create `cli/__tests__/__fixtures__/mcp-solutions/canvas-labels/{main.eligian,host.ts,layout.html,styles.css,STORYBOARD.md}` (shape of `…/mcp-solutions/host-module/`).
- `main.eligian`: the `examples/canvas-globe/main.eligian` pattern without the shader and the point label: `layout "./layout.html"`, `styles "./styles.css"`, `extensions "./host.ts" { renderer Globe }`, `init [ selectElement("#globe") addController("CanvasController", "Globe", "globe") selectElement("#label-iss") addController("PinnedLabelController", "globe", "ISS") ]`, `timeline "globe" in "#globe" using raf { at 0s..10s [ animateParameter("globe", "rotation", 0, 360) ] }`; formatted (`node packages/cli/bin/cli.js fmt --write <file>`).
- `host.ts`: the 2D `Globe` of `examples/canvas-globe/host.ts` with **no `import` statement** (inline structural types; the eval project installs only `eligian`): `contextType = '2d'`, `parameterNames = ['rotation']`, class methods `setup`, `render`, `dispose`, `setParameter`, `project` (draw only when `typeof ctx.arc === 'function'`; project from `canvas.clientWidth` / `clientHeight`, 0 under jsdom, so `--determinism` holds; `ISS` resolves, any other named anchor returns `false`); `export const renderers = { Globe }`.
- `layout.html`: `#globe` containing `#label-iss` (text e.g. `ISS`). `styles.css`: `#globe { position: relative; width: 640px; height: 480px; }`, `#label-iss { position: absolute; margin: -0.5em 0 0 0.5em; }` (offset in margin, no `transform`).
- `STORYBOARD.md`: beats covering 0–10 s in the format `storyboard.beatsCovered` reads (copy the host-module solution's structure).
- **Verify**: `node packages/cli/bin/cli.js check packages/cli/src/__tests__/__fixtures__/mcp-solutions/canvas-labels/main.eligian --max-warnings 0` exits 0; `node packages/cli/bin/cli.js smoke packages/cli/src/__tests__/__fixtures__/mcp-solutions/canvas-labels/main.eligian --determinism --scenario evals/mcp/cases/canvas-labels.scenario.json` exits 0 (once T015 exists).

---

## Group 10 — The eval case through the harness (sequential)

### T017 SC-013, SC-014, SC-015 green

- **Steps**: `pnpm -C packages/cli build`; then `pnpm -C packages/cli exec vitest run src/__tests__/eval-cases.spec.ts src/__tests__/evals-harness.spec.ts src/__tests__/mcp-evals-assert.spec.ts src/__tests__/mcp-solutions-1.spec.ts src/__tests__/mcp-solutions-brief.spec.ts src/__tests__/mcp-scenario.spec.ts` green, with the `canvas-labels` cases listed as run (not skipped) in the verbose output (`--reporter verbose`). `mcp-solutions-1.spec.ts` runs gate steps 1–5 on the solution (strict check, fmt, smoke `--determinism` with the scenario, the case assertions).
- A failure is fixed in the case files or the solution (T015 / T016 files), never by weakening an assertion or the harness.
- Record for compliance (SC-015): `pnpm evals:mcp --case canvas-labels --runs 3` is `pending user` (R-6); artefact `evals/mcp/results/<run-id>/summary.md`.

---

## Group 11 — LANGUAGE_SPEC: the failing tests (parallel; new files only; FR-001–FR-008)

Shared helper for T018 / T019 (duplicated in both files, plan "Test plan"): `const SPEC = fs.readFileSync(path.resolve(__dirname, '../../../../LANGUAGE_SPEC.md'), 'utf8').replace(/\r\n?/g, '\n')`; `sectionOf(spec, headingPrefix)`: from the line that starts with `headingPrefix` to the next line that is a heading (`/^#{1,N} /`) of the same or a higher level (N = the prefix's `#` count); throws if the heading is missing. `eligianBlocks(section)`: the fenced ```` ```eligian ```` blocks whose preceding non-blank line is not `**Syntax**:`; a block is a **program** when it matches `/^timeline\s+"/m`, else a **fragment**.

### T018 [P] `language-spec-canvas.spec.ts` (SC-001–SC-005, SC-006 fragments)

- **File**: create `lang/__tests__/language-spec-canvas.spec.ts`. Imports: `CONTROLLERS` from `../completion/metadata/controllers.generated.js`, `OPERATIONS` from `../completion/metadata/operations.generated.js`, `createTestContext` from `./test-helpers.js`.
- Cases:
  - `describe('§3.2.5 renderers')`, `it.each([...])`: `sectionOf(SPEC, '#### 3.2.5')` contains `renderer Globe` and each of `renderers`, `IRenderer`, `` `setup(context)` ``, `` `render(frame)` ``, `` `dispose()` ``, `class methods`, `contextType`, `'webgl2'`, `'none'`, `` `new Renderer(eventbus)` ``, `host-name-clash`, `unknown-renderer`, `renderer-not-literal`, `host_controller_builtin`, `stand-in`.
  - `describe('§8.1.2 canvas and pinned labels')`, `it.each`: `sectionOf(SPEC, '### 8.1.2')` contains `CanvasController`, `PinnedLabelController`, `maxPixelRatio`, `renderWhenHidden`, `rendererOptions`, `"ISS"`, `descendant`, `margin`, `` `init` ``, `` **Attach canvases in `init`** ``, `canvas-controller-in-timeline`, `invalid-pinned-label-anchor`; plus `it('has a point anchor')`: contains `[0, 0, 0]` or `[x, y, z]`. `it('§3.5 points to Attach canvases in')`: `sectionOf(SPEC, '### 3.5')` contains `Attach canvases in`.
  - `describe('§8.1.1 table')`: `it('one row per controller of the installed eligius')`: rows `[...section.matchAll(/^\| `(\w+)`/gm)].map(m => m[1])`, sorted, equal `CONTROLLERS.map(c => c.name).sort()`; exactly one row starting `` | `CanvasController` `` and one starting `` | `PinnedLabelController` ``. `it('LottieController has target')`: its row contains `target`. `it('IDE Support names the labelId parameters and the canvas completions')`: the line starting `- **Label ID autocomplete**` contains `LabelController` and `PinnedLabelController`; within the slice from `**IDE Support**:` to the section end, some line contains both `CanvasController` and `renderer`, and some line contains both `PinnedLabelController` and `target`.
  - `describe('§8.1.3 frame parameters')`: `it('names every easing of the metadata')`: `const easing = OPERATIONS.find(o => o.name === 'animateParameter')!.parameters.find(p => p.name === 'easing')!`; its `type` is an array of `{ value }` (assert `Array.isArray`), and every `value` occurs in `sectionOf(SPEC, '### 8.1.3')`; `it.each` over `setParameter`, `animateParameter`, `LottieController`, `unknown-parameter-target`, `animate-parameter-placement`, `animate-parameter-in-end`, `animate-parameter-open-range`.
  - `describe('§3.2.2 and §3.2.6 shaders')`: the Import Types list of `#### 3.2.2` contains `` `shader` ``; the line of §3.2.2 that contains `.frag` also contains `.vert`, `.glsl` and `shader`; `sectionOf(SPEC, '#### 3.2.6')` contains `template:shader/`, `rendererOptions`, `shader-outside-renderer-options`, `shader-file-as-html`, `shader-import-error`, `.templates.json`, `eligius-E001`.
  - `describe('keywords, grammar summary, version')`: `it('§2.4 block has renderer and shader')` (the first fenced block of §2.4, split on whitespace, includes both words); `it('Import keywords marks them contextual')` (the line starting `- **Import keywords**` contains `` `renderer` ``, `` `shader` `` and `contextual`); `it('reserved sentence has neither')` (the paragraph starting `**Reserved keywords**` contains neither `` `renderer` `` nor `` `shader` ``); `it('grammar summary')` (the fenced block containing `EligianFile     :=` contains `InitBlock`, `HostRenderer` and `'shader'`); `it('version 1.9.0 and Appendix C')` (`**Version**: 1.9.0`; a line starting `| 1.9.0 |`); `it.each(CODES)('documents %s')` over the 13 codes of FR-007 (`invalid-pinned-label-anchor`, `animate-parameter-placement`, `animate-parameter-open-range`, `animate-parameter-in-end`, `unknown-parameter-target`, `duplicate-init-block`, `canvas-controller-in-timeline`, `unknown-renderer`, `renderer-not-literal`, `host-name-clash`, `shader-import-error`, `shader-outside-renderer-options`, `shader-file-as-html`): `SPEC` contains it.
  - `describe('code blocks')` (`ctx = createTestContext()` in `beforeAll`): over `['#### 3.2.2', '#### 3.2.5', '#### 3.2.6', '### 8.1.2', '### 8.1.3']`: `it('the sections hold a complete program')` (≥ 1 program); `it.each(fragments)('fragment %# parses')`: `(await ctx.parse(block)).parseResult` has `lexerErrors` and `parserErrors` equal to `[]`; `it('§3.2.2 Examples has the shader line')`: §3.2.2 contains the line `import globeFrag from "./globe.frag"` (trailing comment allowed). Because `it.each` needs the list at collection time, compute the blocks at module level from `SPEC` (a missing section throws at collection, which is a red run).
- **Run red**: `pnpm -C packages/language exec vitest run src/__tests__/language-spec-canvas.spec.ts` (collection fails on the missing `#### 3.2.6` / `### 8.1.2` sections, or the cases fail).

### T019 [P] `language-spec-canvas-blocks.spec.ts` (SC-006 programs and JSON, C-14)

- **Files**: create `lang/__tests__/language-spec-canvas-blocks.spec.ts`; create `lang/__tests__/__fixtures__/language-spec-canvas/` only if a block names a file `examples/canvas-globe/` lacks (plan "Project structure").
- Imports: `Effect` from `effect`, `checkFiles` from `../compiler/pipeline/check.js`, `compileWithMap` from `../compiler/pipeline.js`, `normaliseIds` from `../compiler/__tests__/config-baseline.js`.
- `describe('complete programs in the canvas sections')` over the programs of the five sections (same extraction as T018):
  - `it.each(programs)('program %# checks clean next to its files')`: `dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lang-spec-'))`; write the block to `path.join(dir, 'main.eligian')`; for every `"./<file>"` literal in an `import … from`, `layout`, `styles`, `extensions` line, copy `<file>` from `examples/canvas-globe/` or `__fixtures__/language-spec-canvas/`; a name neither provides fails the test with its name; `const [result] = await Effect.runPromise(checkFiles([file]))`; `result.diagnostics.filter(d => d.severity === 'error')` is `[]`. Timeout 60_000; the cases run one after another (no `concurrent`).
  - `it('§8.1.2 has no warnings')`: the first program of §8.1.2 also has no `severity === 'warning'`.
  - `it('§8.1.2 is examples/canvas-globe/main.eligian')`: the block equals the file from its first non-comment line (both `\n`-normalised, trailing whitespace trimmed).
  - `it('§8.1.2 JSON is the compiler output')`: find the line `JSON path: \`initActions[<i>].startOperations\`` in §8.1.2, parse `<i>`, take the next fenced ```` ```json ```` block; compile the program (written to a temp dir as above) with `Effect.runPromise(compileWithMap(source, { sourceUri: file }))`; `expect(normaliseIds(config.initActions[i].startOperations)).toEqual(JSON.parse(block))`.
- **Run red**: `pnpm -C packages/language exec vitest run src/__tests__/language-spec-canvas-blocks.spec.ts` (no §8.1.2 yet).

---

## Group 12 — LANGUAGE_SPEC text (sequential; one shared file; FR-001–FR-008, plan §7)

### T020 §2.4, §3.2.2, §3.2.5, new §3.2.6, §3.5, grammar summary, header, Appendix C

- **File**: edit `LANGUAGE_SPEC.md` (string matches only).
- **Edits**:
  - §2.4: the keyword fence gains a line `renderer shader` after the line holding `init`; the `- **Import keywords**` line (`:217`) gains "`renderer` (contextual, inside an `extensions` block), `shader` (contextual, an asset type)". The `**Reserved keywords**` sentence (`:203`) is unchanged.
  - §3.2.2 (`:406-`): Import Types list gains `` `shader` `` - GLSL shader source, delivered to a renderer as a template; Type Inference gains `.frag`, `.vert`, `.glsl` → `shader` on one line; the **Examples** block gains `import globeFrag from "./globe.frag"       // Inferred as 'shader'`.
  - §3.2.5 (`:537`): title "Extensions Import: host operations, controllers, functions and renderers"; the declaration block gains `renderer Globe` (it stays a fragment: no timeline); the module block gains `export const renderers = { Globe };   // classes implementing IRenderer`; new **Renderers** paragraph (FR-001, from `node_modules/eligius/README.md:750-771`: `IRenderer` exported by `eligius`; `new Renderer(eventbus)`, one per attach; `setup(context)` (may return a promise; `engine.init()` waits; no timeout), `render(frame)` (synchronous), `dispose()` required and **class methods** (an arrow-function field counts as missing); `contextType` `'webgl2'` default, or `'webgl'`, `'2d'`, `'none'`; optional `parameterNames`, `setParameter(name, value)`, `resize(size)`, `project(anchor, out)`, `contextLost()` / `contextRestored(context)`; `context.options` = `rendererOptions` with templates resolved, not sanitised; a renderer takes no DSL parameters); **Rules** gains the one-namespace rule (`host-name-clash`), `host_controller_builtin` for a host controller named `CanvasController` / `PinnedLabelController`, and `renderer-not-literal` / `unknown-renderer` (did-you-mean); **Preview** gains the untrusted stand-in that draws nothing.
  - New `#### 3.2.6 Shader imports` before `### 3.3 Library Import Statements` (`:586`): the FR-005 rules, the template-name examples (`./globe.frag` → `template:shader/globe.frag`, `../shared/noise.glsl` → `template:shader/../shared/noise.glsl`), one fragment example (`import globeFrag from "./globe.frag"`, `extensions "./host.ts" { renderer Globe }`, `init [ selectElement("#stage") addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag }) ]`; no timeline), the three codes, the runtimes, `<out>.templates.json`, `eligian_compile` `templates`, `eligius-E001`.
  - §3.5: after the **Setup belongs in `init`** paragraph (`:1007-1009`), "Why canvases go here: §8.1.2, **Attach canvases in `init`**."
  - Grammar summary (fence with `EligianFile     :=`, `:3648`): `ProgramElement := … | InitBlock`; `InitBlock := 'init' '[' Operations ']' ('[' Operations ']')?`; `ImportStatement := … | ExtensionsImport`; `ExtensionsImport := 'extensions' STRING '{' HostDeclaration* '}'`; `HostDeclaration := HostOperation | HostController | HostFunction | HostRenderer`; `HostRenderer := 'renderer' ID`; `AssetType := 'html' | 'css' | 'media' | 'shader'` (grammar `packages/language/src/eligian.langium`; read only).
  - Header: `**Version**: 1.9.0`, date 2026-12-21, **Recent Changes** (v1.9.0) naming spec 060; Appendix C: a row `| 1.9.0 | 2026-12-21 | **Spec 060 - Canvas rendering** … |` above the `| 1.8.0 |` row (`:3742`).
- **Verify**: `pnpm -C packages/language exec vitest run src/__tests__/language-spec-canvas.spec.ts -t "3.2.5|3.2.2|keywords|3.5"` green (the §8.1.x cases still red until T021).

### T021 §8.1.1 table and IDE Support, new §8.1.2, new §8.1.3

- **File**: edit `LANGUAGE_SPEC.md`; a throw-away script `packages/language/phase5-json.tmp.mts` (deleted in this task).
- **Edits**:
  - §8.1.1 (`:2595-2687`): rows in alphabetical order: `CanvasController` first (`renderer`* (renderer name), `target`, `rendererOptions` (object), `maxPixelRatio` (number), `renderWhenHidden` (boolean); needs `selectedElement`; **Constrained**: needs a declared renderer and the host module), `PinnedLabelController` between `NavigationController` and `ProgressbarController` (`target`*, `anchor`* (array or string), `translationKey` (label id); needs `selectedElement`); `LottieController` gains `target` (string). **IDE Support**: `- **Label ID autocomplete**` (`:2685`) names `LabelController`'s first argument and `PinnedLabelController`'s third (`translationKey`); add `- **Renderer name autocomplete**: at \`CanvasController\`'s first argument, the renderers declared in \`extensions\`` and `- **Target autocomplete**: at \`PinnedLabelController\`'s first argument, the \`CanvasController\` targets of the program`.
  - New `### 8.1.2 Canvas rendering and pinned labels` before `### 8.2` (`:2688`): **Syntax** blocks for both `addController` forms (placeholders); the arguments (README `:789-797`: `maxPixelRatio` default 2, `renderWhenHidden` default false); the CSS-size rule and `<canvas class="eligius-canvas">`; point anchor `[x, y, z]` and named anchor `"ISS"` (unknown name hides the label, reported once); `invalid-pinned-label-anchor`, `unknown_label_id`; **Placement**: descendant of the CanvasController's element, no positioned element in between, centred with a `transform`, offsets in CSS `margin`; the bold lead `` **Attach canvases in `init`** `` (`engine.init()` waits for `setup`; about 16 live WebGL contexts per browser; a timeline action recreates the canvas on every loop and backward seek; `canvas-controller-in-timeline` with *Move to init*; §3.5 referenced); `**Example**:` = `examples/canvas-globe/main.eligian` from its first non-comment line (`layout "./layout.html"`) to the end, verbatim (C-14); a ```` ```ts ```` outline of its `host.ts` (not checked); the line `JSON path: \`initActions[0].startOperations\`` (the index of the action named `init`; canvas-globe has no globals, so `initActions` is `[init]`) followed by a ```` ```json ```` block produced, not typed:
    - write `packages/language/phase5-json.tmp.mts`: `import { Effect } from 'effect'; import { readFileSync } from 'node:fs'; import * as path from 'node:path'; import { compileWithMap } from './src/compiler/pipeline.ts'; import { normaliseIds } from './src/compiler/__tests__/config-baseline.ts'; const file = path.resolve('../../examples/canvas-globe/main.eligian'); const { config } = await Effect.runPromise(compileWithMap(readFileSync(file, 'utf8'), { sourceUri: file })); const i = config.initActions.findIndex(a => a.name === 'init'); console.log(i, JSON.stringify(normaliseIds(config.initActions[i].startOperations), null, 2));`
    - run `pnpm -C packages/language exec tsx phase5-json.tmp.mts`, paste the JSON (and the printed index into the "JSON path:" line), then `rm packages/language/phase5-json.tmp.mts`.
  - New `### 8.1.3 Frame parameters: \`setParameter\` and \`animateParameter\`` after §8.1.2: the two **Syntax** lines; `easing` default `"linear"` and the 13 easings in the order of T009; checked as `parameter_type` with did-you-mean; targets (`CanvasController` `target`, `addController("LottieController", url, target?)`), completed from the program's literals, `unknown-parameter-target` (warning); a placement table (position → result → code) for D6 and its amendment (start operations of a timeline action: fine; end lists and `on leave`: `animate-parameter-in-end`; `on enter`: `animate-parameter-open-range`; any `action` body (also one called from a timed event), an event action, `init`: `animate-parameter-placement`, error); frames are not a DSL construct; one fragment example (an `init` attaching the canvas and a `LottieController` with `target`, plus an `action` with `setParameter`; no timeline), and optionally an `at` example as a complete program checked next to the canvas-globe files.
- **Verify**: `ls packages/language/*.tmp.mts` finds nothing; `pnpm -C packages/language exec vitest run src/__tests__/language-spec-canvas.spec.ts src/__tests__/language-spec-canvas-blocks.spec.ts` green; `pnpm check`.

---

## Group 13 — Tour canvas: the failing test (parallel; new files only; FR-010, FR-021, SC-016, SC-024)

### T022 [P] `tour-canvas.spec.ts` and its scenario

- **Files**: create `cli/__tests__/tour-canvas.spec.ts` and `cli/__tests__/__fixtures__/tour-canvas.scenario.json`.
- Scenario (format `Scenario`, `cli/smoke/scenario.ts:63-66`; amended by ruling Group 14 B-2): steps `{ "navigate": "Engine Reach" }`, `{ "seek": 69 }`, `{ "wait": 100 }`, `{ "snapshot": "beat9" }`, `{ "seek": 75 }`, `{ "wait": 100 }`, `{ "snapshot": "beat10" }`; assertions after `beat9`: `#c5-code-canvas` `hasClass` `in`, `#c5-fx-canvas` `hasClass` `active`; after `beat10`: `{ "timeline": "Engine Reach", "position": { "greaterThan": "beat9" } }`, `#c5-fx-orbit` `controllers` `["CanvasController"]`, `#c5-fx-pin` `controllers` `["PinnedLabelController"]`, `#c5-code-param` `hasClass` `in`, `#c5-fx-canvas` `hasClass` `active`, `#c5-code-recap` `notHasClass` `in`.
- Spec (`requireFreshBundle()` in `beforeAll`; spawn pattern of `agents.spec.ts:574-577`: `spawnSync(process.execPath, [CLI, …], { encoding: 'utf8' })`):
  - `it('the scenario reaches the canvas beats; controllers attached')`: `smoke examples/eligian-tour/tour.eligian --scenario <fixture>` → `status === 0` (print stdout + stderr on failure). Timeout 180_000.
  - `it('the controller chips are the installed controllers')`: `new JSDOM(read('layout.html'))`; `const names = [...doc.querySelectorAll('#c5-fx-ctrl .fx-chip')].map(c => (c as HTMLElement).dataset.controller)`; `expect([...names].sort()).toEqual(CONTROLLERS.map(c => c.name).sort())` and `expect(names).toHaveLength(CONTROLLERS.length)` (`CONTROLLERS` from `@eligian/language/mcp`, `lang/mcp.ts:41`).
  - `it('the tour has no shader')`: no `*.frag` / `*.vert` / `*.glsl` file under `examples/eligian-tour/` (recursive `fs.readdirSync`); the non-comment lines (`!/^\s*\/\//`) of `tour.eligian` match none of `template:`, `.frag`, `shader`.
  - `it('the tour names eleven controllers')`: in `tour.eligian`, `layout.html` and `storyboards/chapter-06-engine-reach.md`, no line matches `/\bnine\b/i` together with `controller` (case-insensitive) and none contains `one of nine`, `nine chips`, `the nine controllers`; beat 6's callout line (`callout("#c5-cl-ctrl"`) contains `CanvasController` and `PinnedLabelController`; the recap beat's `narrate(` line (the beat that reveals `#c5-code-recap`) contains `canvas`.
- **Run red**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts` (the chips have no `data-controller`; the scenario's selectors do not exist).

---

## Group 14 — Tour canvas: program, host, layout, CSS, storyboard, goldens (sequential; FR-010, FR-021, plan §8)

The tour facts (plan §8): renderer `Orbit` (target `orbit`, parameter `angle`, named anchor `moon`), canvas host `#c5-fx-orbit` with the label `#c5-fx-pin` inside it, both inside the effect panel `#c5-fx-canvas`; code blocks `#c5-code-canvas` (beat 9) and `#c5-code-param` (beat 10); tokens `#c5-tok-canvas`, `#c5-tok-param`; callouts `#c5-cl-canvas`, `#c5-cl-param`. No shader, no `@mcp-example` marker added (FR-010, R-4).

### T023 `host.js` exports the `Orbit` renderer

- **File**: edit `tour/host.js`.
- **Edits**: header comment names the renderer; `class Orbit` with `contextType = '2d'`, `parameterNames = ['angle']`, class methods (not arrow fields) `setup(context)` (keep the canvas and its 2D context), `render(frame)` (draw a circle and a moon dot at `angle` only when `typeof ctx.arc === 'function'`), `dispose()`, `setParameter(name, value)` (stores `angle`), `project(anchor, out)` (only the named anchor `moon`: a point on a circle at `angle`, computed from `canvas.clientWidth` / `clientHeight`, which are 0 under jsdom, so projections stay constant and `--determinism` holds; any other anchor returns `false`), following `examples/canvas-globe/host.ts`'s structure in JS; `export const renderers = { Orbit };`. `operations`, `controllers`, `functions` unchanged.
- **Verify**: `node --check examples/eligian-tour/host.js`.

### T024 `layout.html` and `tour.css`

- **Files**: edit `tour/layout.html`, `tour/tour.css`.
- `layout.html` (`#ch5`): two code blocks `pre#c5-code-canvas.code` (showing `renderer Orbit` in the `extensions` block, the `export const renderers = { Orbit }` line and the `init [ … addController("CanvasController", "Orbit", "orbit") … ]` block, with `<span id="c5-tok-canvas" class="tok">init</span>`) and `pre#c5-code-param.code` (the `animateParameter("orbit", "angle", 0, 360, "easeInOutSine")` line and the `PinnedLabelController` attach, with `#c5-tok-param`), placed before `#c5-code-recap`, in the markup style of the existing `#c5-code-*` blocks; effect panel `div#c5-fx-canvas.fx` before `#c5-fx-done` holding `div#c5-fx-orbit` with `span#c5-fx-pin` (text `moon`) inside; callouts `div#c5-cl-canvas.callout`, `div#c5-cl-param.callout` beside the other `#c5-cl-*`; `#c5-fx-ctrl` (`:594-598`): every chip gains `data-controller="<full name>"` (`DOMEventListenerController`, `KeyboardController`, `LabelController`, `LottieController`, `MutationObserverController`, `NavigationController`, `ProgressbarController`, `RoutingController`, `SubtitlesController`) and two chips are added, `<span class="fx-chip" data-controller="CanvasController">Canvas</span>` and `<span class="fx-chip" data-controller="PinnedLabelController">PinnedLabel</span>` (C-5); the comment that says "the nine controllers" says "the eleven controllers"; the file's header panel map (if it lists panels) gains the new ids.
- `tour.css`: `#c5-fx-orbit { position: relative; width: …; height: …; }` (a CSS size, README "Layout"); `#c5-fx-pin { position: absolute; margin: …; }` (offset in margin, no `transform`); the anchor pairs `#c5-tok-canvas { anchor-name: --c5-cl-canvas; }` / `#c5-cl-canvas { position-anchor: --c5-cl-canvas; }` and the same for `param`, next to the other chapter-6 pairs, plus the narrow-screen list that names the callouts; the beat map (`:1706-1714`): `#c5-code-canvas, #c5-fx-canvas { --beat: 9; }`, `#c5-code-param { --beat: 10; }`, `#c5-code-recap, #c5-fx-done { --beat: 11; }` (was 9).
- **Verify**: the chip case of `tour-canvas.spec.ts` green: `pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts -t "chips"`.

### T025 `tour.eligian`: renderer, `init`, beats 9 and 10, recap 11, eleven controllers

- **File**: edit `tour/tour.eligian`.
- **Edits**:
  - In the `extensions "./host.js"` block (`:42-45`, inside the existing `extensions-declaration` marker, C-6): `renderer Orbit`.
  - Right after that marker's `// @mcp-end` (`:46`), the tour's first program-level `init` block: `init [ selectElement("#c5-fx-orbit") addController("CanvasController", "Orbit", "orbit") selectElement("#c5-fx-pin") addController("PinnedLabelController", "orbit", "moon") ]` (one operation per line, a short comment above it saying both attach once at `engine.init()`).
  - Chapter 6 header comment (`:721-729`): "controllers (eleven of them)" and the REAL list gains "the orbit canvas host.js draws (beats 9–10)".
  - Beat 6 (`:806-813`): narration "one of nine" → "one of eleven"; callout keeps the nine short names and ends with ` · new in 4.4: CanvasController · PinnedLabelController`.
  - After beat 8 (`:824-832`): `// Beat 9 — canvas: a host renderer attached in init (65–73 s)` `for 8s as b9 [ narrate("…a renderer declared in extensions, exported by host.js, attached once in init — drawn by host.js right now.") revealBlock("#c5-code-canvas") spotlight("#c5-tok-canvas") callout("#c5-cl-canvas", "…") demo("#c5-fx-canvas") ]`; `// Beat 10 — frame parameters and a pinned label (73–81 s)` `for 8s as b10 [ narrate("…animateParameter in this beat drives angle; the moon label follows the point the renderer projects.") revealBlock("#c5-code-param") spotlight("#c5-tok-param") callout("#c5-cl-param", "…") animateParameter("orbit", "angle", 0, 360, "easeInOutSine") demo("#c5-fx-canvas") ]`.
  - Recap: comment "Beat 11 — recap … (81–89 s)", `for 8s as b11`, narration names "a canvas" among the listed features.
  - `node packages/cli/bin/cli.js fmt --write examples/eligian-tour/tour.eligian`.
- **Verify**: `pnpm -C packages/cli build` (regenerates the tour's example chunks); `node packages/cli/bin/cli.js check examples/eligian-tour/tour.eligian --max-warnings 0` exits 0; `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian` exits 0 (no `--determinism`, ruling Group 14 B-1); `pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts src/__tests__/tour-beat-map.spec.ts` green except the storyboard line of "eleven controllers" (T026).

### T026 The chapter-6 storyboard

- **File**: edit `tour/storyboards/chapter-06-engine-reach.md`.
- **Edits**: the intro (`:7`) says eleven controllers and names the canvas; beat 6's text (`:221`, `:231`) names eleven and lists `CanvasController` and `PinnedLabelController`; new sections `### Beat 9 — canvas (65–73 s, \`as b9\`) **new**` (mentions `CanvasController`, `renderer Orbit`, `init`) and `### Beat 10 — frame parameters and a pinned label (73–81 s, \`as b10\`) **new**` (mentions `animateParameter` and `PinnedLabelController`), each in the format of the existing beat sections; the recap becomes `### Beat 11 — recap (81–89 s, \`as b11\`)`; §5 Files (`:353`) updates the counts of code blocks, effect panels and callouts; §2 acceptance gains the canvas checks (the canvas is drawn in a browser, the moon label follows the angle, the chips show eleven controllers).
- **Verify**: `grep -c "CanvasController\|animateParameter\|PinnedLabelController" examples/eligian-tour/storyboards/chapter-06-engine-reach.md` ≥ 3; `pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts src/__tests__/storyboard.spec.ts` green.

### T027 Goldens, ranking and the tour-reading tests (SC-016, SC-017)

- **Files** (only these change): `cli/__tests__/__fixtures__/mcp/brief/tour-baseline/compile.json` (C-3, A-3), `lang/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json` (C-4, A-4), `packages/cli/scripts/operation-ranking.json` (departure 1), and assertions of `cli/__tests__/mcp-brief-adopt.spec.ts` only where the tour's renderer changes a fact (departure 4); a throw-away `packages/language/phase5-golden.tmp.mts` (deleted in this task).
- **Steps**:
  - Tour config golden: write `packages/language/phase5-golden.tmp.mts`: `import { writeFileSync } from 'node:fs'; import * as path from 'node:path'; import { compileForBaseline } from './src/compiler/__tests__/config-baseline.ts'; const text = await compileForBaseline(path.resolve('../../examples/eligian-tour/tour.eligian')); if (text === undefined) throw new Error('tour does not compile'); writeFileSync('src/compiler/__tests__/__fixtures__/configs-before/examples/eligian-tour/tour.eligian.json', text);`. Run `pnpm -C packages/language exec tsx phase5-golden.tmp.mts`, then `rm packages/language/phase5-golden.tmp.mts`. Never run `config-baseline.ts --write` (it rewrites the whole directory and would add a canvas-globe golden).
  - `pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-additions.spec.ts -t "the tour unchanged"`; update `compile.json` by hand to the values the diff reports (Engine Reach `duration` 73 → 89 and its `timelineActions`, `initActions`, operation counts, `controllers`, `chars`), editing `structuredContent` and the `raw` text together, values normalised as `normalizeBaseline` does; re-run green.
  - `pnpm -C packages/cli rank:operations`; `pnpm -C packages/cli exec vitest run src/__tests__/mcp-knowledge.spec.ts -t "ranking"` green.
  - Run `pnpm -C packages/cli exec vitest run src/__tests__/mcp-brief-adopt.spec.ts src/__tests__/mcp-runtime-claims.spec.ts src/__tests__/mcp-tool-mix.spec.ts src/__tests__/review.spec.ts src/__tests__/package-bin.spec.ts src/__tests__/tour-canvas.spec.ts src/__tests__/tour-beat-map.spec.ts src/__tests__/mcp-knowledge.spec.ts` and `pnpm -C packages/language exec vitest run src/compiler/__tests__/origin.spec.ts`; any assertion updated is a tour fact that changed (name it for compliance, SC-017).
  - Examples gates: `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian` exit 0 (no `--determinism` on the tour, ruling Group 14 B-1).
- **Verify**: `git status --porcelain -- "packages/*/src/**/__fixtures__"` lists only the two goldens plus this phase's new fixtures; `ls packages/language/*.tmp.mts` finds nothing; every command above exits 0.

---

## Group 15 — Reach text and snippets (sequential; FR-009, FR-015–FR-018)

### T028 Two snippets: `Init block` and `Canvas`

- **Files**: edit `lang/completion/__tests__/timeline-events.spec.ts`, then `ext/snippets/eligian.json`.
- **Failing test first**: in `describe('extension snippets …')` add `test('the canvas snippets')`: `Object.keys(snippets)` has length 9 and contains `Init block` and `Canvas`; `snippets['Init block'].prefix === 'init'` and its `body.join('\n')` contains `init [`; `snippets.Canvas.prefix === 'canvas'` and its joined body contains `init [`, `addController("CanvasController"` and `addController("PinnedLabelController"`. Run red: `pnpm -C packages/language exec vitest run src/completion/__tests__/timeline-events.spec.ts -t "snippets"`.
- **Implement**: append the two entries of plan §9 verbatim (`"Init block"`: prefix `init`, body `["init [", "\t$1", "] [", "\t$0", "]"]`; `"Canvas"`: prefix `canvas`, body with `selectElement("${1:#canvas}")`, `addController("CanvasController", "${2:<Renderer>}", "${3:target}", { $4 })`, `selectElement("${5:#label}")`, `addController("PinnedLabelController", "${3:target}", [0, 0, 0])$0`), each with a `description`.
- **Verify**: `pnpm -C packages/language exec vitest run src/completion/__tests__/timeline-events.spec.ts` green (the existing `test.each` parses both, FR-018 parse-only); `pnpm -C packages/extension exec vitest run src/__tests__/build-output.spec.ts` green (the snippet file stays in the allow-list; locate the file with `Glob` `packages/extension/**/build-output.spec.ts` if the path differs).

### T029 `eligian init --template canvas` is an unknown template (FR-015, SC-012)

- **File**: edit `cli/__tests__/init.spec.ts`. Passes before the change (it pins that no starter is added).
- **Test**: `it('--template canvas is an unknown template (real entry)')`: `requireFreshBundle()`; `spawnSync(process.execPath, [CLI, 'init', tmp, '--template', 'canvas'], { encoding: 'utf8' })` with `tmp` a fresh `fs.mkdtempSync` dir; `status === 2`; `stdout + stderr` contains `Unknown template 'canvas'` (`cli/init.ts:55-62`). Also assert `findStarter('canvas') === undefined` (import from `@eligian/language`, as the file's other starter cases do).
- **Verify**: `pnpm -C packages/cli build && pnpm -C packages/cli exec vitest run src/__tests__/init.spec.ts` green.

### T030 `examples/README.md`: the Canvas Globe section (FR-009, SC-021)

- **File**: edit `examples/README.md`.
- A `## Canvas Globe` section after "The Eligian Tour" (`:6-24`): what it shows (a 2D host renderer on a canvas attached in `init`, `animateParameter` turning it, a point-anchored and a named-anchor pinned label, a shader import as a template), its files (`main.eligian`, `host.ts`, `globe.frag`, `layout.html`, `styles.css`), how to watch it (`eligian dev examples/canvas-globe/main.eligian --open`), and that CI checks, smokes and format-checks it like the tour.
- **Verify**: `grep -n "eligian dev examples/canvas-globe/main.eligian" examples/README.md` finds a line under `## Canvas Globe`; `pnpm -C packages/cli exec vitest run src/__tests__/canvas-globe-example.spec.ts` green and unchanged.

### T031 The three READMEs (FR-016, FR-018, SC-018)

- **Files**: edit `README.md`, `ext/README.md`, `packages/cli/README.md`.
- `README.md` "🎨 Concise, Readable Syntax" (within `## ✨ Key Features`, `:71-`): one bullet "**Canvas rendering**: host renderers on a canvas (`renderer` in `extensions`, `CanvasController`), labels pinned to projected points, `setParameter` / `animateParameter` with easings, shader imports as templates, attached once in an `init` block".
- `ext/README.md` (`## Features`): the `- **Host modules**` bullet (`:14`) adds renderers and "in an untrusted workspace a declared renderer is a stand-in that draws nothing"; a new **Canvas** bullet (renderer and target completion, anchor and placement checks, shader Go to Definition and hover, shader hot reload in the preview); the **Snippets** bullet (`:28`) lists `init` and `canvas`.
- `packages/cli/README.md`: under "Specify Output File" (`:59-64`) one paragraph on `<out>.templates.json` (written next to `-o <file>` when the program imports shaders; with `-o -` nothing is written and a note goes to stderr); `#### Limits` (`:392-411`) gains "**Canvas renderers** run against fake 2D / WebGL contexts under jsdom: setup, parameters and projection run, nothing is drawn; look at the result in `eligian dev`".
- **Verify** (SC-018 greps): `grep -n -i "canvas" README.md packages/extension/README.md` finds a line inside each feature list; `grep -n "templates.json" packages/cli/README.md`; a `canvas` or `renderer` line inside `#### Limits`; the `- **Host modules**` line of `packages/extension/README.md` contains `renderer` and `stand-in`.

### T032 AGENTS.md "DSL features"

- **File**: edit `AGENTS.md` (repo root).
- One new line in "## DSL features (one-liners …)", after **Host modules**: "- **Canvas rendering** (spec 060): `renderer` in `extensions`, `CanvasController` / `PinnedLabelController`, `setParameter` / `animateParameter`, `init [ … ] [ … ]`, shader imports → `template:shader/<path>` (`compiler/operations/host-operations.ts`, `utils/shader-imports.ts`, `compiler/transformers/init-transformer.ts`, `validators/shader-validator.ts`)". Before writing, confirm each path exists (`Glob` under `packages/language/src/`); cite only existing files. The **Host modules** line's example gains `renderer Globe`.
- **Verify**: `grep -n "renderer" AGENTS.md` finds the new line and the `- **Host modules**` line.

### T033 CHANGELOG (FR-017, SC-019)

- **File**: edit `CHANGELOG.md`.
- One bullet under `## Unreleased` → `### Added`: "**Canvas rendering documentation (spec 060 phase 5).** …" naming the LANGUAGE_SPEC sections (3.2.5 renderers, 3.2.6 shader imports, 8.1.2 canvas and pinned labels, 8.1.3 frame parameters, version 1.9.0), `map-canvas-rendering`, `map-pinned-labels`, `map-frame-parameters`, `map-shaders` and the shorter AGENTS.md index (one line per kind), the `new-presentation` host-module step, the tour's canvas beats and the eleven-controller correction, the `init` / `canvas` snippets, and the eval case `canvas-labels`. The bullet contains the literal `spec 060 phase 5`. No other `Unreleased` line changes.
- **Verify**: `git diff -U0 CHANGELOG.md` shows only added lines; the added line contains `spec 060 phase 5`, `map-canvas-rendering` and `canvas-labels`.

---

## Group 16 — Integration (sequential; SC-022, SC-023)

### T034 Full gates

- Run, each exiting 0 (record the summary lines for compliance):
  - `pnpm build`
  - `pnpm typecheck`
  - `pnpm typecheck:tests`
  - `pnpm check` (0 errors / 0 warnings, no fixes left)
  - `pnpm run ci`
  - `pnpm test`
  - `pnpm effect:check` (language and cli: 0 errors, 0 warnings)
  - `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`
  - `node packages/cli/bin/cli.js smoke examples/canvas-globe/main.eligian --determinism`
  - `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian` (no `--determinism`, ruling Group 14 B-1)
  - `pnpm test:coverage:ci` (language thresholds lines 79.8 / functions 80 / branches 69.9 and the cli thresholds, none lowered; no vitest config edited)
  - `pnpm -C packages/cli exec vitest run src/__tests__/tour-canvas.spec.ts src/__tests__/init.spec.ts src/__tests__/agents.spec.ts src/__tests__/mcp-solutions-1.spec.ts --reporter verbose`: every spawned / fresh-bundle case listed as run, none skipped.
- A failure is triaged under "Defects found" (task, symptom, cause, fix, FR / SC) and fixed at its source.
- **Result (2026-12-21, run on the working tree at HEAD `1b52140`; every command exit 0, no defect found):**
  - `pnpm build`: exit 0; `generate-knowledge: 444 files in …\packages\cli\dist\docs`.
  - `pnpm typecheck` (`tsc -b tsconfig.build.json`): exit 0, no output.
  - `pnpm typecheck:tests` (language, cli, extension, shared-utils `tsconfig.test.json`): exit 0, no output.
  - `pnpm check`: `Checked 1020 files in 538ms. No fixes applied.`; `git status --porcelain` identical before and after.
  - `pnpm run ci`: `Checked 1020 files in 346ms. No fixes applied.` (`biome ci --error-on-warnings`).
  - `pnpm test`: shared-utils `Test Files 8 passed (8)`, `Tests 119 passed (119)`; language `Test Files 278 passed | 1 skipped (279)`, `Tests 3955 passed | 23 skipped (3978)`; extension `Test Files 65 passed (65)`, `Tests 820 passed (820)`; cli `Test Files 113 passed | 1 skipped (114)`, `Tests 3325 passed | 36 skipped (3361)`; cli-bin `Test Files 1 passed (1)`, `Tests 20 passed (20)`. The phase adds no `skip` / `skipIf` / `runIf` (`git diff 1b52140` of the test dirs, and grep of the three new specs: none).
  - `pnpm effect:check`: language `Checked 273 files out of 273 files. 0 errors, 0 warnings and 0 messages.`; cli `Checked 357 files out of 357 files. 0 errors, 0 warnings and 0 messages.`
  - `pnpm run check:examples`: `9 files, 0 errors, 0 warnings` (`--max-warnings 0`), then `examples/demo.eligian` `1 file, 0 errors, 5 warnings` (the script's second command, no `--max-warnings`; `demo.eligian` is untouched by this phase).
  - `pnpm run fmt:examples`: `All 13 files formatted`.
  - `pnpm run smoke:examples`: `10 files, 12 timelines played, 0 errors, 0 warnings`.
  - `node packages/cli/bin/cli.js smoke examples/canvas-globe/main.eligian --determinism`: `timeline 'globe': 2 positions ok`, `1 file, 1 timeline played, 0 errors, 0 warnings`.
  - `node packages/cli/bin/cli.js smoke examples/eligian-tour/tour.eligian` (ruling B-1): `timeline 'Engine Reach': 12 positions ok`, `1 file, 9 timelines played, 0 errors, 0 warnings`.
  - `pnpm test:coverage:ci`: exit 0, thresholds met. Language `All files | 91.91 (stmts) | 83.84 (branch) | 94.33 (funcs) | 93.16 (lines)`; cli `All files | 92.71 | 85.05 | 94.79 | 93.54`; test counts as in `pnpm test`. `git diff --stat 1b52140 -- '**/vitest.config.*'`: empty (no vitest config edited).
  - Verbose spawned specs: `Test Files 4 passed (4)`, `Tests 73 passed (73)`, no skipped case. Run, among others: `agents.spec.ts > spawned > agents setup --client cursor placed before [dir] writes into dir`; `init.spec.ts > --template canvas is an unknown template (real entry)` and the four starters `checks without errors or warnings`; `mcp-solutions-1.spec.ts > the solution count is 15…`, `the port-from-json source > passes the gate steps with its scenario`, `audio-lyrics passes gate steps 1–5…`, `canvas-labels passes gate steps 1–5, every step-4 operation has an origin`; `tour-canvas.spec.ts` all four (`the scenario reaches the canvas beats; controllers attached`, `the controller chips are the installed controllers`, `the tour has no shader`, `the tour names eleven controllers`).

### T035 Footprint and the measurements compliance needs

- SC-022: `git diff --name-only 1b52140 -- packages/extension/src packages/language/src packages/cli/src` plus `git ls-files --others --exclude-standard -- packages/extension/src packages/language/src packages/cli/src` lists only files named in spec.md's amended New components table (A-2), nothing under `packages/extension/src`; `git status --porcelain` lists no `*.tmp.mts`.
- Collect for the build stage's compliance step (it writes `compliance.md`; no task writes it): the AGENTS.md block byte count and headroom (SC-010, from T002 / T012 and the final `dist/docs/agents-block.md`); the prompt length (SC-011, T013); the SC-009, SC-016, SC-018, SC-019, SC-024 greps run verbatim from spec.md; each tour-reading test update of T027 (SC-017); `pnpm evals:mcp --case canvas-labels --runs 3` as `pending user` with the expected artefact `evals/mcp/results/<run-id>/summary.md` (SC-015, R-6).

## Defects found

<!-- Triage notes the gates add during the build stage: task, symptom, cause, fix, and the FR / SC it touches. -->

- **Group 5 gate (a1)**, `pnpm -C packages/cli test`, 6 reds. (1) Four `FR-012 pointers in existing chunks` cases: the planned red of T004, owned by T010 (Group 6); left alone. (2) `mcp-docs.spec.ts` › `no arguments: the index` and `mcp-knowledge.spec.ts` › `index ≤ 12000 chars`: 12,121 chars against the 12,000-char no-argument budget (058 phase 1 SC-011 / phase 2 FR-077; "shorten cards, never raise the cap"). Cause: the four new cards were 266–347-char lines (about 1,170 chars of card text), against about 100 for the existing chunks. Fix: frontmatter `card` only in the four T006–T009 chunks, each now one sentence (135–144-char lines) that keeps the SC-008 query tokens (`renderer`, `canvas`, `label`, `anchor`, `easing`, `shader`, `frag`, `template`). Titles, `use_cases` and bodies are unchanged. The index is about 11,480 chars, with about 520 left for later groups. Re-run of the two files: only (1) fails (80 passed). FR-011, SC-007, SC-008.
- **Group 8 gate (a1)**, scoped vitest (4 files), 17 reds; build, typecheck, typecheck:tests, `pnpm run ci`, `effect:check:cli` green. Every red is T014's planned failing-first red (T014 "Edits (tests that go red until Group 9)"): ENOENT on `evals/mcp/cases/canvas-labels.json`, `canvas-labels/brief.md` or `__fixtures__/mcp-solutions/canvas-labels` (11 cases, including `an incomplete copy fails coverage`, which loops `readCase` over `CASE_IDS`), and the counts read from `evals/mcp/cases/*.json` (`CASE_IDS`, `mcp-solutions-harness.ts:35-39`): 14 ids against 15, 12 brief fixtures against 13, so `parseHarnessArgs(['--case', 'canvas-labels'], CASE_IDS)` returns its unknown-case message. Owned by T015 / T016 (Group 9); no code change. FR-019, FR-020, SC-013–SC-015.

- Build ruling (Group 8, 2026-12-21): Group 8 is test-first by design (its 17 red cases need `evals/mcp/cases/canvas-labels.json`, `cases/canvas-labels/brief.md` and `__fixtures__/mcp-solutions/canvas-labels/`, which Group 9 creates), but its name ("failing first") does not match the workflow's test-first pattern, so the gate ran four fixer rounds and stopped red. Typecheck, Biome, `run ci` and `effect:check:cli` were green. Resumed with `expected_red_groups: ["Group 8"]` and `gate_epochs: {"Group 8": 2}`; Group 10's gate and the final full `pnpm test` must turn the 17 cases green.
- **Group 13 gate (a1)**, `vitest run src/__tests__/tour-canvas.spec.ts`, 3 reds; build, typecheck, typecheck:tests, `pnpm run ci`, `effect:check:cli` green, and `the tour has no shader` passes. Every red is T022's planned "Run red" (the chips have no `data-controller`; the scenario's selectors do not exist), owned by Group 14: (1) `the scenario reaches the canvas beats` — smoke reports `#c5-fx-orbit`, `#c5-fx-pin`, `#c5-code-canvas`, `#c5-code-param`, `#c5-fx-canvas` "not an id of the layout" and `position expected 75, got 0.1` (Engine Reach is 73 s until T025 adds beats 9–10 and moves the recap to 81–89 s); owned by T024 / T025. (2) `the controller chips` — nine chips, every `data-controller` `undefined`; owned by T024. (3) `the tour names eleven controllers` — `tour.eligian` still says "controllers (nine of them)" and "one of nine"; owned by T025 / T026. No code change. FR-010, FR-021, SC-016, SC-024.

- Build ruling (Group 13, 2026-12-21): the same miss as Group 8: "Tour canvas failing test" (singular) did not match the test-first pattern, so its 3 planned reds (the tour content comes in Group 14) ran four fixer rounds. The workflow's `isExpectedRed` pattern now also matches "failing test" and "failing first" (post-processing only); resumed with `expected_red_groups: ["Group 8", "Group 13"]` and `gate_epochs: {"Group 8": 2, "Group 13": 2}`. Group 14's gate must turn `tour-canvas.spec.ts` green.

### Build ruling, Group 14 (2026-12-21, main loop; provisional, for the user to confirm)

- **B-1 (T025 Q1, T027 Blocker A): the tour is not required to pass `smoke --determinism`.** It already failed at the phase's base commit (`git archive HEAD examples/eligian-tour`: 1022 errors, all nine chapters, exit 1): the beats add classes (`in`, `active`, `spot`, `typing`) in start ops, and a straight seek does not replay a beat that is already past. CI's `smoke:examples` does not pass `--determinism`. Beats 9–10 add errors of the same kind only, none about the pinned label's style. Making all nine chapters seek-idempotent is a tour rewrite outside this phase; noted as a follow-up. SC-016, T025, T027 and the Group 14 / final gates now require plain `smoke` on the tour to exit 0. `canvas-globe` and the `canvas-labels` solution keep `--determinism` (SC-014, SC-023).
- **B-2 (T025 Q2, T027 Blocker B): the T022 scenario fixture is amended.** The seek leaves the timeline playing (the position drifts past 75 by 0.3 s, beyond the 0.1 s tolerance), a snapshot straight after a seek precedes the beat's start ops, and a seek to 75 never runs beat 9's `revealBlock`. The fixture now seeks into beat 9 (69 s) and beat 10 (75 s), waits 100 ms before each snapshot, and asserts the position only as `greaterThan` the beat-9 snapshot. Every class and controller assertion the plan listed is kept, each at the snapshot of the beat that sets it. Verified in the main loop: the real entry `smoke examples/eligian-tour/tour.eligian --scenario <fixture>` exits 0 three runs in a row; flipping the recap assertion to `hasClass` makes it exit 1 with "assertion after \"beat10\" on #c5-code-recap".
- T025's and T027's own edits stand as reported; they are unblocked.

# Compliance report: Phase 3 — host renderers (phase-3-host-renderers)

**Overall status: COMPLETE on the automated criteria, with one manual item pending the user.**
There are no fail or partial items. SC-016 (c), the manual Extension Development Host run, is
`pending user` by decision (Q4, R-5, SC-024). The build workflow cannot run it, and the spec allows
completing the phase on the automated SCs.

## Pending user: SC-016 (c), the manual preview run (decided Q4, R-5)

**Status: `pending user`.** SC-016 (a) and (b) are automated and pass.

Fixture: `packages/cli/src/__tests__/__fixtures__/renderers/` (`main.eligian` declares
`renderer Dots` from `./host.ts` and attaches it with
`addController("CanvasController", "Dots", "dots")` in `init`).

Steps:

1. `pnpm build`, then start the extension in an Extension Development Host (F5 in VS Code on this
   repo) and open the folder `packages/cli/src/__tests__/__fixtures__/renderers/` in it.
2. **Trusted workspace** (*Workspaces: Manage Workspace Trust* → Trust). Open `main.eligian` and
   start the preview. Run *Developer: Open Webview Developer Tools* on the preview.
   - Expected: the webview's DOM holds one `canvas.eligius-canvas` element (inside `#stage`);
     no error notification is shown in VS Code.
3. **Untrusted workspace** (*Workspaces: Manage Workspace Trust* → Don't Trust / Restricted Mode).
   Reopen the preview of `main.eligian` and its webview developer tools.
   - Expected: the preview starts; VS Code shows the untrusted-host warning naming renderers; the
     webview console shows the line
     `[Eligian preview] Dots from ./host.ts skipped: the workspace is not trusted`
     (`packages/extension/media/host-registrations.ts:68`); no error notification is shown.

Record of the run (to be filled in by the user):

| Date | Trusted: observation | Untrusted: observation | Result |
|---|---|---|---|
| | | | pending user |

## Compliance table

All rows are pass. Evidence is condensed from the verification agents' verbatim observations.

| Item | Verdict | Evidence |
|---|---|---|
| FR-001 | pass | `eligian.langium:180-181` `HostDeclaration: HostOperation \| HostController \| HostFunction \| HostRenderer;`, `:193-194` `HostRenderer: 'renderer' name=ActionName;`. Regenerated `generated/ast.ts` has `isHostRenderer`. `host-renderers.spec.ts` "parses alone and among the other kinds" passes. |
| FR-002 | pass | `renderer` ends both `ActionName` (:511) and `Identifier` (:1027). `RESERVED_KEYWORDS` untouched. `keyword-identifiers.spec.ts` `describe('renderer as a name')` passes: "18 files, 551 passed". |
| FR-003 | pass | `SPACED_KEYWORDS` gains `renderer`. tmLanguage pattern `(?:operation\|controller\|function\|init\|renderer)(?![\w])(?!\s*\()`. Formatter, textmate, completion and `names every grammar keyword` tests pass. |
| FR-004 | pass | `host-operations.ts` exports `hostRenderers`, `findHostRenderer`. `HostModule.renderers` is set by `hostModuleOf`. `mcp.ts` exports `hostRenderers`. `pnpm typecheck` and `pnpm typecheck:tests` exit 0. |
| FR-005 | pass | `validators/operation-call/renderer-validator.ts` reports `renderer-not-literal` and `unknown-renderer` on args index 1, skips libraries for literals, no code action. Registered at `eligian-validator.ts:186`. `host-renderers.spec.ts` renderer block passes. |
| FR-006 | pass | `extensions-validator.ts` keeps a name-keyed map of kinds. Real CLI on a program with cross-kind and same-kind duplicates printed: "5:14  error    'x' is already declared as a host operation: names are unique across operations, controllers, functions and renderers  host-name-clash" / "6:14  error    Duplicate host controller 'x'  duplicate_host_declaration" / "8:12  error    Duplicate host renderer 'G'  duplicate_host_declaration" / "1 file, 3 errors, 0 warnings". `host-renderers.spec.ts`: "Tests  36 passed (36)". |
| FR-007 | pass | No code change needed. `host_controller_builtin` still covers both canvas controllers. H10 cases for `controller CanvasController()` and `controller PinnedLabelController(target)` pass. |
| FR-008 | pass | `rendererItemsAt` in `completion/argument-value-completion.ts`, merged in `eligian-completion-provider.ts:152-156`. `renderer-completion.spec.ts`: six cases pass. |
| FR-009 | pass | `hover/hover-builders.ts` renderer hover (heading, module path, `RENDERER_CONTRACT`). Undeclared name returns no renderer hover. `hover-provider.spec.ts` passes. |
| FR-010 | pass | `eligius-lint.ts:51` `customRenderers: host?.renderers ?? []`. `eligius-lint.spec.ts` control gives E320, E001 message contains "is a renderer, not an operation". |
| FR-011 | pass | `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111', 'E320']`. `eligius-E320.md` overlay deleted ("No such file"). `mcp-knowledge.spec.ts` and `mcp-render.spec.ts` pass. |
| FR-012 | pass | Callers `cli/src/check/lint.ts:17` and `extension/src/language/eligius-lint.ts:49` unchanged and pass `host`. Real `cli.js check .../renderers-smoke/main.eligian`: "1 file, 0 errors, 0 warnings", exit 0. |
| FR-013 | pass | `dev/host-module.ts` `HostRegistrations.renderers`, `registrationsOf` picks `renderers`. `host-module.spec.ts`: `missing` equals `['renderers.Moon']`, code `smoke-host-export-missing`. |
| FR-014 | pass | `runtime-bundler.ts:171,235` add a `renderers` map only when non-empty. `runtime-bundler.spec.ts` asserts `"Globe": host.renderers?.["Globe"]`. Real `cli.js compile ... --bundle` exit 0, bundle contains `"Dots": renderers?.["Dots"]`. |
| FR-015 | pass | `smoke-runner.ts` merges renderers (`RESOURCE_KINDS`). `smoke-renderers.spec.ts` problems `[]`, pin style contains `translate(`. Real `cli.js smoke .../renderers-smoke/main.eligian`: "0 errors, 0 warnings", exit 0. |
| FR-016 | pass | No dev-specific change. `dev-server.spec.ts` asserts `__dotsSetup` is 1 and one `#stage > canvas.eligius-canvas`. |
| FR-017 | pass | `extension/media/host-registrations.ts` `HostPayload.renderers`, `pick`, stand-in classes with `contextType = 'none'`, prototype `setup/render/dispose`. `host-registrations.spec.ts` passes. |
| FR-018 | pass | `PreviewPanel.ts:738` `renderers: host.renderers`, notice names renderers. `preview-panel-lifecycle.spec.ts` "untrusted: payload renderers, stub, notice names renderers" passes. |
| FR-019 | pass | `media/preview.ts` passes registrations through unchanged. `preview-messages.spec.ts` "a stub host with renderers reaches EligiusResourceImporter" passes. |
| FR-020 | pass | `mcp/tools/project.ts:168,490` `renderers` in schema and output. `mcp-project.spec.ts` "lists declared renderers", "no renderers: empty list". |
| FR-021 | pass | `mcp/brief/adopt.ts` `renderers` fact and canvas row in H1. `mcp-brief-adopt.spec.ts` passes: `{ need: 'canvas', detail: 'Globe' }`; no `renderers` key without renderers. |
| FR-022 | pass | `TREE_VERSION = 2`, H1 gains `canvas`, new H4 with `since: 2`, `SCOPE_IDS['host-module']` includes H4. brief tree, engine, values, scoped specs pass: "Tests  862 passed (862)". |
| FR-023 | pass | `CanvasController.md` and `PinnedLabelController.md` are `status: constrained` with renderer probes. `mcp-knowledge.spec.ts` and `mcp-docs.spec.ts` pass. |
| FR-024 | pass | `host-modules-contract.md` declares `renderer Globe`, exports `renderers`, has a `## Renderers` section and checking notes. Knowledge caps pass. |
| FR-025 | pass | `codes.ts:157-160` registers the three codes. Overlays `unknown-renderer.md`, `renderer-not-literal.md`, `host-name-clash.md` exist. Registry and knowledge specs pass. |
| FR-026 | pass | Five specs updated with `renderer` declarations only. 0 removed and 0 added `expect(` lines each. `frame-parameter-validation.spec.ts` needs no change. |
| FR-027 | pass | `utils/library-renderers.ts`, `checkLibraryRenderers`, scope-provider cache. Real CLI: "8:10  error    Unknown renderer 'Glob' in action 'a' (./lib.eligian): the extensions import declares 'Globe'. Did you mean: Globe?  unknown-renderer", exit 1, no `eligius-E320`. |
| FR-028 | pass | `render.ts` `FIRST_PARAGRAPH_ONLY` for the two canvas controllers. Other cards equal the golden. Cap stays 6000. |
| FR-029 | pass | `PROJECTION_DECLARING`, `getDeclaredProjectionTargets`, `checkProjectionTarget`, completion at argument 1 of `addController("PinnedLabelController", …)`. `pinned-label-target.spec.ts` passes. |
| FR-030 | pass | `CHANGELOG.md` has the Added, Changed and corrected Eligius 4.4.0 entries. |
| SC-001 | pass | `host-renderers.spec.ts` "parses alone and among the other kinds" ✓, 0 lexer/parser errors. |
| SC-002 | pass | `renderer as a name` cases pass: "Test Files  18 passed (18) / Tests  551 passed \| 1 skipped (552)". `check:examples` exit 0. |
| SC-003 | pass | Formatter, textmate, completion specs pass. CLI run "Test Files  17 passed (17) / Tests  862 passed (862)". |
| SC-004 | pass | All CanvasController renderer cases pass (misspelt, empty, no extensions, const, parameter, Lottie, library, init/at/on enter/action, no quick fix). |
| SC-005 | pass | All 11 clash blocks give one `host-name-clash`; same-kind gives duplicate only. Scan of 56 files: "files=56 extensions-blocks=28 cross-kind-clashes=0". |
| SC-006 | pass | `host_controller_builtin` cases ✓ for both canvas controllers. |
| SC-007 | pass | `host-modules.spec.ts`: `hostModuleOf` equals `{path:'./h.ts',operations:['a'],controllers:[],functions:[],renderers:['Globe','Moon']}`. |
| SC-008 | pass | `renderer-completion.spec.ts` six cases ✓. |
| SC-009 | pass | `renderer hover (spec 060 phase 3)` cases pass. |
| SC-010 | pass | `eligius-lint.spec.ts` E320 length 1 via `lintConfiguration`, 0 via `lintCompiledConfig`; E001 "is a renderer, not an operation". Overlay file gone. |
| SC-011 | pass | `host-module.spec.ts` "registrationsOf picks renderers", "a missing renderer export", "smoke reports a missing renderer export" ✓. |
| SC-012 | pass | Entry equals goldens (no-host, host-without-renderers). HEAD's `generateEntryPoint` independently: "HEAD no-host === golden: true / HEAD host-without-renderers === golden: true / NOW host renderers:[] === golden: true". `bundle-runs.spec.ts` renderer run ✓. Goldens are un-ignored by `.gitignore:30` (`git check-ignore -v` now shows the negation rule), so they can be committed. |
| SC-013 | pass | `smoke-renderers.spec.ts` 3/3. Real entry: `check` "1 file, 0 errors, 0 warnings", `smoke` "1 file, 1 timeline played, 0 errors, 0 warnings", `--determinism` same. Negative control with `Dot`: "Unknown renderer 'Dot' ... Did you mean: Dots? unknown-renderer", exit 1. |
| SC-014 | pass | `dev-server.spec.ts` "the dev bundle runs a declared renderer" ✓ 263ms. |
| SC-015 | pass | `host-registrations.spec.ts`: "Test Files  3 passed (3) / Tests  33 passed (33)". |
| SC-016 | pass (a, b); (c) pending user | (a) and (b) ✓ in `preview-messages.spec.ts` and `preview-panel-lifecycle.spec.ts`. (c) recorded as `pending user` above. |
| SC-017 | pass | `mcp-project.spec.ts` "lists declared renderers", "no renderers: empty list" ✓. |
| SC-018 | pass | `mcp-brief-adopt.spec.ts` renderers cases ✓. |
| SC-019 | pass | Tree has 64 questions, version 2, H4 `since: 2`. Brief specs: "Tests  862 passed (862)". |
| SC-020 | pass | Both overlays `constrained`. `controllers.md` is 5224 words, cap 6000 unchanged. |
| SC-021 | pass | `host-modules-contract.md` lines 25, 35, 92 (`## Renderers`), 94, 120 contain the required text. |
| SC-022 | pass | Codes registered, overlays 58/60/92 words (≤120). Registry spec passes. |
| SC-023 | pass | "removed expect lines: 0" for each of the five files. |
| SC-024 | pass | build, typecheck:tests, `run ci`, `pnpm test`, check/fmt/smoke examples, `effect:check` (0 errors, 0 warnings on 270 and 354 files), `test:coverage:ci` all exit 0. Coverage: language 91.7/83.52/94.14/92.96, cli 92.78/85.14/94.74/93.62, thresholds unchanged. |
| SC-025 | pass | `host-renderers-library.spec.ts` ✓. Real CLI output as FR-027. `check-renderers.spec.ts` ✓. |
| SC-026 | pass | HEAD render against golden: "same=36 diff=0 controllers=9". Cap 6000 unchanged. |
| SC-027 | pass | `pinned-label-target.spec.ts` ✓. Overlay mentions `PinnedLabelController` (98 words). |
| XC-typecheck | pass | `pnpm typecheck` and `pnpm typecheck:tests` EXIT=0. |
| XC-biome-ci | pass | "Checked 1002 files in 369ms. No fixes applied." EXIT=0. |
| XC-effect-check | pass | "0 errors, 0 warnings and 0 messages." for language and cli. |
| XC-build | pass | "Build succeeded", BUILD_EXIT=0. |
| XC-tests-pass | pass | language "Tests  3744 passed \| 23 skipped (3767)", cli "Tests  3244 passed \| 35 skipped (3279)", extension "Tests  807 passed (807)", COV_EXIT=0. |
| XC-coverage-thresholds | pass | Above all thresholds; no `vitest.config.ts` diff. |
| XC-no-banned-imports | pass | No `eligius/src`, typir or `../eligius/` import in the diff; matches are prose in spec/plan only. |
| XC-no-generated-edits | pass | No `*.generated.ts` modified; `generated/` is gitignored and regenerated. |
| XC-mcp-no-stdout | pass | Only `stdio.ts` redirects console to stderr; no new stdout writes. |
| XC-deps-in-cli-dependencies | pass | No `package.json` or lockfile diff. |
| XC-generated-artifacts-in-files | pass | New overlays appear once each in `dist/docs/overlays.json`; `files` covers `dist/docs/**`. |

## Implementation notes

- **T002 (blocked, then resolved):** the root `.gitignore` `*.js` rule hid the two entry-point goldens. A negation was added at `.gitignore:30`, and `git check-ignore -v` now reports it. `.gitignore` is therefore part of the diff.
- **T004:** `generated/` is gitignored, so the planned `git status` check on it cannot work. It was verified through `isHostRenderer` at `generated/ast.ts:720` instead.
- **T006 (blocked, then resolved):** `pnpm build` failed on `extensions-validator.ts` (`parameters` missing on `HostRenderer`), because the parameter guard was planned for T010. The guard is now `isHostOperation(declaration) || isHostController(declaration)`, and the build is green.
- **T010:** the test helper uses `in "div"` instead of `#s`. Error positions use the last occurrence within the declaration block.
- **T012:** `resolveActionImport` is not exported, so its lookup is repeated inline in `library-renderers.ts`.
- **T014:** in the host controller case, `addController("Pulse")` shares the `init` block with the CanvasController call.
- **T018:** both bundle tests wait for jsdom's DOMContentLoaded first, otherwise the engine starts twice (`__dotsSetup === 2`).
- **T020:** `eligian check` prints `file` and `line:col` on separate lines, so the test runs with `cwd` set to the fixture directory.
- **T022:** `typecheck:tests` failed at the time on `host-registrations.spec.ts(75,7)` TS2352 from T021's test. The final gate run is green.
- **T025:** four existing tables in `brief-tree.spec.ts` and one in `brief-engine.spec.ts` (`notApplicable` 22) had to be updated for H4. Plan C-5 had missed the last one.
- **T027:** `mcp-docs` test uses `{ ids: ['controllers'], detail: true }`. Section word counts: CanvasController 467, PinnedLabelController 451.
- **T028:** the `IRenderer` typings live in `node_modules/eligius/dist/configuration-api.d.mts:301-382`, not where the plan said.
- **T030 defects fixed:** `mcp-entry.spec.ts` export list gained `'hostRenderers'`. The `tools-list-phase3.json.snap` snapshot was updated with `-u` (+40 / -1, only the `renderers` property and its `required` entry).
- Task checkboxes in `tasks.md` were left unticked.

## Remaining steps for the human loop

1. Run the manual SC-016 (c) check above and fill in its record table.
2. Review the diff (ignore CRLF/EOL noise).
3. Commit. The workflow never commits.

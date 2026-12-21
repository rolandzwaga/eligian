# Compliance report: Phase 2 — the init block (phase-2-init-block)

**Overall status: COMPLETE** (all 62 items carry verdict pass, zero fail or partial).

Caveat, stated first: the task notes of T022 and T034 end in `blocked` (SC-015 "several end failures" vs Eligius; SC-007 vs FR-011 end list; stale tour baseline). The item evidence below, collected after those notes, shows the follow-up state: the boom-two case now expects one `smoke-engine-error` at `boom()` and none at `boom2()`, and the full gates are green (`pnpm test` exit 0, coverage exit 0). This report did not re-run the gates; it relies on the item evidence.

## Compliance table (evidence condensed from the item records)

| ID | Verdict | Evidence |
|---|---|---|
| FR-001 | pass | eligian.langium:79 `| InitBlock` in ProgramElement; :87-89 InitBlock rule; generated/ast.ts:804 `export interface InitBlock`; init-block.spec.ts "parses with and without the end list" passed (14 files / 435 tests). |
| FR-002 | pass | ActionName (:505) and Identifier (:1020) end `| 'function' | 'init'`; RESERVED_KEYWORDS/NAME_RULES diffs empty; keyword-identifiers.spec.ts `init as a name` passed; `check:examples` exit 0. |
| FR-003 | pass | duplicate-validator.ts:50-58 error on every block after the first (`duplicate-init-block`); init-transformer fails with TransformError; both tests passed. |
| FR-004 | pass | Library rule unchanged; import-validator diff empty; "a library cannot hold one" passed. |
| FR-005 | pass | action-validator.ts:320-323 `checkControlFlowPairingInInit`, registered eligian-validator.ts:211; SC-006 tests passed. |
| FR-006 | pass | PLACEMENT_BY_OWNER has no InitBlock keys; it.each asserts 1 `animate-parameter-placement`, 0 `animate-parameter-in-end`. |
| FR-007 | pass | init-transformer.ts shares one scope, start `false` / end `true`; pushed after init-globaldata (ast-transformer.ts:249-250); 5 compiler tests passed. |
| FR-008 | pass | transformOperationStatement reused, no init branch; compiler init-block.spec.ts `action-body rules` passed. |
| FR-009 | pass | operation-origin.ts:21 adds `'init'`; origin-rules.ts:79-82 `init` rule (200 chars measured); origin, mcp-knowledge, mcp-compile specs passed. |
| FR-010 | pass | action `sourceLocation: getSourceLocation(block)`; eligian-map.spec.ts passed. |
| FR-011 | pass | operation-dataflow.ts:194-205 fresh trackers per list; test asserts ValidationError and fix `Insert selectElement("")`. |
| FR-012 | pass | transformInitBlock returns undefined without a block; golden spec passed without -u; snapshots dir clean; check:examples exit 0. |
| FR-013 | pass | engine-factory-021f1589.mjs:13733 `_startedInitActions.add(action)`, :13908 reversed list; smoke-init-block.spec.ts real-engine tests passed (6 files / 175 tests). |
| FR-014 | pass | eligian-document-symbol-provider.ts:85 / `initBlock()`; document-symbols.spec.ts passed. |
| FR-015 | pass | format-rules.ts:226-230 includes `isInitBlock`; formatter.spec.ts passed; `fmt:examples` "All 12 files formatted". |
| FR-016 | pass | completion/context.ts:178-179 `inInit`; completion.spec.ts init tests passed. |
| FR-017 | pass | eligian-hover-provider.ts:147-149 INIT_HOVER; hover-provider.spec.ts passed. |
| FR-018 | pass | packages/language/syntaxes/eligian.tmLanguage.json:127 `(?:operation|controller|function|init)(?![\w])(?!\s*\()`; textmate-grammar.spec.ts passed. |
| FR-019 | pass | eligian-map.ts:242 `locateInitFailure`, exported in compiler/index.ts; eligian-map.spec.ts passed. |
| FR-020 | pass | smoke-runner.ts:312/:330/:362 `initPhase`, :404-407 `InitPhaseFailure` handling; init-failure.ts; SC-015 cases passed. |
| FR-021 | pass | media/preview.ts:120-128, :187, :330-341, :366; PreviewPanel.ts:670/:789; preview-messages and preview-panel-messages specs passed (31 tests). |
| FR-022 | pass | client-runtime.ts:95 init wrapper; runtime-reports.ts `actionId?: string`; dev-server.ts:469 `locateInitFailure`; dev-server/dev-client specs passed. |
| FR-023 | pass | engine-error-format.ts:76 already spreads `config.initActions`; smoke-init-block.spec.ts:264 passed. |
| FR-024 | pass | canvas-placement-validator.ts, code `canvas-controller-in-timeline`, registered eligian-validator.ts:183; canvas-controller-placement.spec.ts passed. |
| FR-025 | pass | lsp/move-to-init-fix.ts:396 `moveToInitFix`, wired at eligian-code-action-provider.ts:129; Move to init tests passed. |
| FR-026 | pass | codes.ts:153-155; two overlay .md files exist; registry and mcp-knowledge specs passed. |
| FR-027 | pass | LANGUAGE_SPEC.md: TOC 3.5, keyword table, section `### 3.5 The `init` Block` (:941). |
| FR-028 | pass | `git diff --stat packages/cli/src/mcp/brief/` empty; tree.ts:9 `TREE_VERSION = 1`. |
| FR-029 | pass | map-program-and-config.md: table row, "The init block" section, probe (snapshot `map-program-and-config-2.json.snap` added), Rules line; instructions.ts and AGENTS.md diffs empty. |
| FR-030 | pass | tour.eligian:651 callout; layout.html:430 init line; check:examples exit 0. |
| FR-031 | pass | CHANGELOG.md Unreleased/Added gains the init block and `canvas-controller-in-timeline` bullets. |
| SC-001 | pass | init-block.spec.ts:28-39; "Test Files 14 passed (14) Tests 435 passed | 1 skipped (436)". |
| SC-002 | pass | `describe('init as a name')` incl. named import compiled via temp dir; `Test Files 2 passed (2) Tests 50 passed (50)`; typecheck 0; `pnpm run ci` 0; `pnpm test` 0 (language 3654 passed | 23 skipped; extension 802; cli 3213 | 35 skipped + 20). |
| SC-003 | pass | `✓ init block > three blocks: two duplicate-init-block errors`, `✓ init action > a second block fails the transform`. |
| SC-004 | pass | `✓ init block > a library cannot hold one`. |
| SC-005 | pass | four `animateParameter in init is an error` cases passed. |
| SC-006 | pass | start list / end list pairing tests passed. |
| SC-007 | pass | `after init-globaldata`, `alone without runtime globals`, `start and end lists`, `empty block` passed. |
| SC-008 | pass | action-body rules cases (call, endable, with, for, if, else, interaction) passed. |
| SC-009 | pass | origin.spec.ts, mcp-knowledge.spec.ts, mcp-compile.spec.ts explain case passed; CLI batch 175 tests. |
| SC-010 | pass | `✓ eligian-map.spec.ts > init block in the map > one kind init action named init`. |
| SC-011 | pass | `✓ init block > a missing selectedElement is reported and fixed (FR-011, SC-011)`. |
| SC-012 | pass | golden spec `Tests 6 passed (6)`; snapshot diff empty; check:examples 0. |
| SC-013 | pass | four real-engine tests; `expect(recorded).toEqual(['tl-end', 'init-end'])`. |
| SC-014 | pass | stage.eligian fixture; `✓ smoke > visible at 0 and after a loop wrap (SC-014)`, `> also with determinism`. |
| SC-015 | pass | start, end, end-with-every-engine, scenario, scenario-alone, boom-two (one error at boom(), none at boom2()), unlocated, selector miss, mixed AggregateError all passed. |
| SC-016 | pass | webview cases (a)(b)(c) assert `failureContext`; `Test Files 2 passed (2) Tests 31 passed (31)`. |
| SC-017 | pass | dev-client, runtime-reports, dev-server init specs passed; verification-ladder.md / README diffs empty. |
| SC-018 | pass | `locateInitFailure` cases (exact, through called action, setData ambiguity, end phase, unknown path) passed. |
| SC-019 | pass | `✓ document symbols > lists the init block in source order`. |
| SC-020 | pass | formatter init tests passed; `All 12 files formatted`. |
| SC-021 | pass | four completion tests passed. |
| SC-022 | pass | two hover tests passed. |
| SC-023 | pass | `keyword "init" is scoped`, `init is a keyword before [ but not before (` passed. |
| SC-024 | pass | canvas-controller-in-timeline warn / not-warn cases, `LottieController never` passed. |
| SC-025 | pass | Move to init tests incl. not-movable cases passed; 0 warnings after fix. |
| SC-026 | pass | diagnostics.md lines 35 and 51; agents.spec.ts + mcp-instructions.spec.ts `Tests 61 passed (61)`; instructions.ts unmodified. |
| SC-027 | pass | LANGUAGE_SPEC lines 948, 963; CHANGELOG lines 6-8; tour.eligian:651; layout.html:430; check/fmt/smoke:examples exit 0 (`9 files, 11 timelines played, 0 errors, 0 warnings`). |
| SC-028 | pass | brief/ diff empty; `TREE_VERSION = 1`. |
| SC-029 | pass | build 0; typecheck:tests 0; `pnpm run ci` 0; effect:check 0 (language 268 files, cli 352 files, 0 errors, 0 warnings, 0 messages); `test:coverage:ci` 0 (language 91.57/83.26/94.04/92.86); thresholds unchanged. |
| SC-029-typecheck | pass | `pnpm typecheck` and `pnpm typecheck:tests` EXIT=0. |
| SC-029-ci-biome | pass | `Checked 989 files in 482ms. No fixes applied.` EXIT=0 with `--error-on-warnings`. |
| SC-029-effect-check | pass | `0 errors, 0 warnings and 0 messages.` for both projects. |
| SC-029-coverage | pass | EXIT=0; no "does not meet" matches; no vitest config in the diff. |
| SC-X-no-eligius-src-imports | pass | grep over diff matched nothing; untracked matches only prose in spec.md / plan.md. |
| SC-X-no-generated-edits | pass | no generated file in the diff; regenerated ast.ts, grammar.ts, module.ts identical. |
| SC-X-mcp-stdout-purity | pass | only existing stdio.ts redirect matched; no new stdout writes. |
| SC-X-cli-dependencies | pass | no package.json or lockfile change. |
| SC-X-generated-artifacts-in-files | pass | overlays in `dist/docs/overlays.json`; package `files` covers `dist/docs/**`. |

## Implementation notes (deviations reported by task agents)

- T003: the tracked grammar is packages/language/syntaxes/eligian.tmLanguage.json (the extension copy is gitignored build output); `init()` asserts `entity.name.function.eligian`, not undefined.
- T006: the `with` body's `addClass` is retagged `'init'` (only the generated selectElement is `'with'`); CSS registry needed in a test.
- T008: diagnostic code read from `d.data?.code`.
- T010: failure `_tag` is `ValidationError` with kind `SemanticValidation` (pipeline validates first).
- T012 / T034 / T029: FR-011 analyses the end list from empty data, so SC-007's and the SC-009 fixture's end lists, and the probe in map-program-and-config.md, need a `selectElement` first; tests and probe were adjusted accordingly. SC-010 text should be aligned with this.
- T015: completion test uses a string const (after a number const only time units are offered); a closed one-line action still offers operations (pre-existing, not fixed).
- T018: `styles.css` got an extra `#missing {}` rule.
- T020: event-action test uses `on event "e" action handler`, since `h` is a keyword.
- T021 / T020: tests import a CSS registry to reach 0 errors.
- T022 (blocked, then superseded): Eligius stops an action's end list at its first failing operation, so boom-two yields one error; evidence now shows that expectation.
- T023: Spy `detach` must be a prototype method for Eligius 4.4.1's importer.
- T024: `describeReport` change in dev-server.ts was made early to keep typecheck green.
- T029: new section placed before Rules so the existing probe snapshot is untouched; new snapshot file untracked.
- T033: two doc comments reworded to avoid the word `AggregateError`.
- T034 (blocked): the diagnostic-code-ranking.json and tour baseline (`tour.eligian.json`) are in the working-tree diff; later item evidence shows the full test run green.
- Spec D-2 (spec.md ~line 412) still says `unhandled-rejection` for `eligian dev`, outdated versus A-2.

## Remaining steps for the human loop

1. Review the diff (including untracked `map-program-and-config-2.json.snap` and the regenerated ranking / tour baseline files).
2. Confirm the T022 and T034 rulings (boom-two single error; end lists select first; baseline regeneration) are what you want recorded in the spec rows.
3. Commit on a feature branch (the workflow never commits).

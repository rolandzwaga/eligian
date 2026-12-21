# Implementation Plan: canvas rendering, Phase 4: shaders as templates

**Branch**: `chore/eligius-4.4.0` | **Date**: 2026-12-21 | **Spec**: [spec.md](./spec.md)
**Input**: `specs/060-canvas-rendering/phase-4-shaders/spec.md` (reviewed, clarified 2026-12-21: Q1–Q7), roadmap §1 (success criterion), §3 (D3, D4, D5), §4 phase 4, §5, §6; the Eligius hand-off `../eligius/specs/008-webgl-support/eligian-handoff.md` (H4 lint, H6.1–H6.5, "Tests worth having" 1, 6, 7, 9).

Every claim about existing code below was checked on 2026-12-21 with typegraph (`ts_module_exports`, `ts_references`) or with Grep / Read, and is cited as `file:line`. Paths are relative to `packages/<pkg>/src/` unless they start with `packages/`, `examples/`, `node_modules/` or the repo root. Eligius behaviour is cited from the installed package (eligius **4.4.1**): `node_modules/eligius/dist/engine-factory-021f1589.mjs` shortened to `ef.mjs`, `dist/locale-manager-7a5b3126.d.mts` to `lm.d.mts`, `dist/lint.mjs` / `dist/lint.d.mts` as is. `../eligius/src` was not read for code and is never imported.

## Summary

Phase 4 adds one grammar keyword (`shader` in `AssetType`) and threads one new value, the program's **templates map** (`{ "shader/<path>": <text> }`), from the compile result to every runtime that already exists. The new code is one pure module (`utils/shader-imports.ts`), one validator (`validators/shader-validator.ts`), one tiny async reader for the hover (`hover/shader-head.ts`), one CLI helper (`templatesPath`) and the tests; everything else is an edit of an existing function.

1. **Grammar and editor**: `'shader'` in `AssetType`, `Identifier`, `ActionName`; `pnpm langium:generate`; TextMate pattern (FR-001–FR-003).
2. **Language**: `inferAssetType` knows `frag` / `vert` / `glsl`; every asset-type union widened (FR-004, plus the Typir inferrer, A-2); `shaderTemplateName`, `isInRendererOptions`, `buildShaderTemplates` (FR-005, FR-007, FR-010); shader imports in the `@` scope and the constant map as `template:` strings (FR-006); `ShaderValidator` (FR-007, FR-009); `ShaderImportError` (FR-018); completion filter (FR-028); Go to Definition and hover (FR-019–FR-021).
3. **Compile result**: `EligiusIR.templates`, `compileWithMap` / `compileProgramWithMap` / `tryCompileProgramWithMap` / `compileFile` return it (FR-010, FR-029).
4. **Lint**: `lintCompiledConfig(…, templates?)` with the names, from the CLI and the language server (FR-017).
5. **Runtimes**: the bundle entry's `templates:` (bundle and `eligian dev`, FR-011, FR-012), `SmokeOptions.templates` (FR-013), the preview's `initialize` payload, registrations and shader-file watch (FR-014).
6. **CLI / MCP**: the `<out>.templates.json` sidecar (FR-015), `eligian_compile` `templates` (FR-016).
7. **Knowledge, CHANGELOG, example**: three diagnostic overlays (FR-024), one `Unreleased` entry (FR-025), `examples/canvas-globe/` (FR-027) and the real-engine smoke test (FR-026).

Two plan-stage findings need spec amendments **before tasks.md** (C-1 → A-1, C-2 → A-2); the others are plan readings that change no FR / SC text.

## Technical context

**Language/Version**: TypeScript 7 (`tsc` = tsgo), ES2020 lib (no `Array#at`), Node ≥ 20.
**Primary dependencies**: Langium 4.4.2 (`AstUtils`, `CstUtils`, `GrammarUtils`; `DefaultCompletionProvider.getReferenceCandidates`, `node_modules/.pnpm/langium@4.4.2/node_modules/langium/lib/lsp/completion/completion-provider.d.ts:160`), Effect v4 (compiler pipeline, bundler, MCP tool: object spreads only), `eligius@4.4.1` (`eligius/lint`, `eligius/runtime`), jsdom, Vitest, Biome. No new dependency.
**Storage**: none new. No new golden; the phase 3 entry-point goldens are reused unchanged (SC-012).
**Testing**: Vitest per package; language helpers `createTestContext()` (EmptyFileSystem, `__tests__/test-helpers.ts:337-339`), `getErrors()` / `getWarnings()`; real-file documents through `ctx.parse(text, { documentUri })` (`test-helpers.ts:425` doc, the pattern of `__tests__/asset-import-validator-codes.spec.ts:69-73`); smoke through `compileFile` + `smokeConfig` (`cli/src/__tests__/smoke-renderers.spec.ts:27-80` model); bundle / dev in their own jsdom window (`bundler/bundle-runs.spec.ts:114-160`, `dev-server.spec.ts:1223-1293` models); spawned real entry (`smoke-renderers.spec.ts:69-78` model).
**Target platform**: Windows and Linux (CI is Linux). CLI, `eligian mcp`, language server, VS Code extension host and webview, `eligian dev` page.
**Effect**: touched Effect code: `transformAST` (`compiler/ast-transformer.ts:95-345`, one plain call inside the existing `Effect.gen`), `compileWithMap` / `compileProgramWithMap` (`compiler/pipeline.ts:265-299`, the result spread), `createBundle` / `bundleRuntime` (`cli/src/bundler/index.ts:250-258`, `bundler/runtime-bundler.ts:295-300`, one field passed), `eligian_compile`'s handler and `Schema` structs (`cli/src/mcp/tools/compile.ts:97-139`, `:522-545`). No new service, layer or error type (the new `ShaderImportError` is a plain tagged `AssetError` member, not an Effect failure). `pnpm effect:check:language` and `pnpm effect:check:cli` must stay 0 / 0.
**Constraints**: stdout of `eligian compile -o -` is the configuration only, stdout of `eligian mcp` protocol frames only; no new import in the CLI entry or `eligian mcp`'s static graph beyond workspace source already in it; language coverage (lines 79.8 / functions 80 / branches 69.9) must not drop; the AGENTS.md knowledge block (6 bytes left, roadmap §2) is untouched (overlays are not index chunks).

## Constitution check

| Principle | Status |
|---|---|
| I Simplicity first | One keyword; the templates map reuses the asset loader's existing read (recorded under the import path in `shaderTexts`, C-6), the existing constant folding (`VariableReference` case, `expression-transformer.ts:90-112`) and the existing smoke merge (`mergeRegistrations` already merges `templates`, `smoke/smoke-runner.ts:424-447`). New modules: `utils/shader-imports.ts` (pure), `validators/shader-validator.ts`, `hover/shader-head.ts` (one async read). No new DI service, MCP tool, chunk or CLI flag. |
| II / V / XX / XXV Testing, TDD | Each FR has a failing-first case (Test plan); `specs/TESTING_GUIDE.md` templates; real-file language cases in their own spec files (workspace contamination, AGENTS.md "Testing"). |
| III / XVII Effect | Only result spreads inside existing `Effect.gen` bodies; `effect:check` both projects in the gates. No thrown exception added to the pipeline (the template map builder is total). |
| IV Clear errors | `shader-outside-renderer-options` names the import and the one allowed place; `shader-file-as-html` names the path; `shader-import-error` is "Asset file not found: <path>" with the asset hint. |
| VI / VII Immutability | `buildShaderTemplates` returns a new frozen record; validators and the completion filter read the AST only. |
| IX Grammar | One alternative in `AssetType`, `'shader'` in two keyword-tolerant rules, comments updated; `generated/` only through `pnpm langium:generate`. |
| XI Biome | `pnpm check` after each group. `examples/` and fixtures are outside Biome's scope (AGENTS.md "Conventions"). |
| XII No premature docs | LANGUAGE_SPEC, README, tour, `eligian_docs` chunks stay with phase 5 (spec non-goals). Only the overlays every new code requires, one CHANGELOG entry (FR-025) and the example the exit measures (R-2). |
| XIV Windows paths | Template names are POSIX-normalised from the import string (FR-005), the sidecar path is a string transform of the output path, the preview resolves with `path.resolve`. SC-004 runs on both platforms. |
| XV Eligius research | Behaviour from `dist` and README only. |
| XXII Sed safety | Edits by string match only. |

No violations; no complexity tracking.

## Corrections and plan-level readings (found while planning)

- **C-1 `generated/` is not committed.** The spec's edge case "Stale caches" says "The generated AST is committed with the grammar change". `.gitignore:8` ignores `**/src/generated` (`git check-ignore -v packages/language/src/generated/ast.ts`), and `pnpm build` regenerates it (`packages/language/package.json:46-47`: `build` runs `generate`, which ends with `langium:generate`). No FR depends on the sentence; it is corrected so compliance does not look for a committed `ast.ts`. **Amendment A-1** (editorial).
- **C-2 Typir has its own extension table.** FR-004 lists the unions an asset type flows into, but Typir's named-import inference does not use `inferAssetType`. It calls `inferAssetTypeFromExtension(node.path)` (`type-system-typir/inference/import-inference.ts:121-125`), whose `switch` maps `css`, `html` / `htm`, `mp4` / `webm` / `ogg` / `mp3` / `wav` and returns `'html'` for every other extension (`type-system-typir/utils/asset-type-inferrer.ts:32-55`, "Default to html for unknown extensions"). Its result type is Typir's own `AssetType = 'html' | 'css' | 'media' | 'json'` (`type-system-typir/types/typir-types.ts:17`). Without a change, `import f from "./globe.frag"` is typed `Import<html>` (the type name, `types/import-type.ts:64`), and `@f` (inferred as its `NamedImport`, `eligian-type-system.ts:278-279`) is an HTML import to the type system. **Amendment A-2**: FR-004 gains a bullet: "Typir's `AssetType` (`type-system-typir/types/typir-types.ts:17`) gains `'shader'`, and `inferAssetTypeFromExtension` (`type-system-typir/utils/asset-type-inferrer.ts:32`) maps `frag`, `vert` and `glsl` to `'shader'` (its `'html'` default is unchanged), so a shader import is `Import<shader>` to Typir". SC-001 gains: "in `type-system-typir/inference/__tests__/inference-resolves-types.spec.ts` the `NamedImport` of `import f from "./globe.frag"` infers the resolved type `Import<shader>`; in `type-system-typir/utils/__tests__/asset-type-inferrer.spec.ts` `.frag`, `.vert`, `.glsl` and `.FRAG` give `'shader'`".
- **C-3 Validator groups.** `registerValidationChecks` registers one group per AST node type ("Each AST node type belongs to exactly one group", `eligian-validator.ts:95-101`): `DefaultImport` / `NamedImport` are in the imports group (`:139-143`, `v.imports`), `VariableReference` in the timeline group (`:161`, `v.timeline.checkTimeConstantReference`). So `ShaderValidator` is a collaborator, as phase 3's `RendererValidator` is inside `ImportValidator` (`validators/import-validator.ts:21-32`): `ImportValidator.checkShaderAsHtml` and `TimelineValidator.checkShaderReference` forward to it. A plan reading; FR-007 / FR-009 do not name the group.
- **C-4 Where `isShaderImport` lives.** FR-006 says the predicate is a sibling of `isHtmlImport` in `utils/program-helpers.ts` (`:115-117`); the spec's "New components" row lists it in `utils/shader-imports.ts`. Both hold: `isShaderImport` and `getShaderImports` are defined in `program-helpers.ts` beside `isHtmlImport` / `getHTMLImports` (`:125-127`), and `utils/shader-imports.ts` re-exports them (it imports `program-helpers.ts`; `program-helpers.ts` does not import it, so no cycle).
- **C-5 Shader constants read nothing.** The HTML loop of `buildConstantMapWithFailures` reads the file even without a source path, resolving against `process.cwd()` (`compiler/constant-folder.ts:83-110`). The shader loop added after it computes `template:` + `shaderTemplateName(path)` and reads nothing (FR-006), so `@f` compiles without a source path and with a missing file.
- **C-6 The text is already read once; it is kept under its path, not its name.** `loadProgramAssets` reads every named import that is not `media` (`const content = loader.loadFile(absolutePath)`, `asset-loading/compiler-integration.ts:213`) and stores it as `importMap[importInfo.name] = content` (`:248`); a shader import reaches that branch once `inferImportAssetType` returns `'shader'` (`:275-301`) and `validateAsset` accepts it. `importMap` cannot be the source of the templates map: it shares its keys with the default imports (`importMap.provider = importInfo.path`, `:204`; `.layout = content`, `:217`; `.styles = content`, `:221`; `.locales = content`, `:241`), imports are processed in document order (`extractImports`, `:313-355`), and `layout`, `styles`, `provider` and `locales` are valid import names (they are in `Identifier`, `eligian.langium:1018-1027`, and not in `RESERVED_KEYWORDS`, `validators/validation-constants.ts:10-35`; default and named imports mix in any order, `ProgramStatement`, `eligian.langium:75-76`). So `import layout from "./globe.frag"` followed by `layout "./layout.html"` would leave the HTML under `importMap.layout`. Instead, the same branch also records a shader's text in a new optional `AssetLoadingResult.shaderTexts: Record<string, string>` keyed by the import's `path` string (the `importStmt.path` that `extractImports` copies, `:331-349`, so `buildShaderTemplates` looks it up with `imp.path`); the field is created only when a shader loads, so the existing `toEqual` of a shaderless result (`asset-loading/__tests__/compiler-integration.spec.ts:187-192`) and the `loadProgramAssets` mock (`__tests__/asset-import-validator-codes.spec.ts:79`) stay valid. `buildShaderTemplates(program, assets.shaderTexts)` builds the map from that one read (FR-010 "read through the asset loader", FR-029 "none … re-reads a file"). `compileFile` already calls `loadProgramAssets` once more for `assetCount` before `compileWithMap` (`cli/src/compile-file.ts:293-308`); that double read predates this phase and is unchanged. FR-029 is about the consumers of the map, which never read a shader.
- **C-7 The hover reads with `node:fs/promises`.** `createTestContext()` builds services on `EmptyFileSystem` (`test-helpers.ts:337-339`), so Langium's `FileSystemProvider` (`readFile`, `langium/lib/workspace/file-system-provider.d.ts:53`) cannot read the fixture files SC-010 hovers. The asset code reads with Node directly (`NodeAssetLoader`), and validation code avoids synchronous disk access on the LSP loop (B25, `validators/program/asset-import-validator.ts:31-35`). So `hover/shader-head.ts` reads asynchronously with `node:fs/promises`; `getHoverContent` is already `async` (`eligian-hover-provider.ts:104`). One more file than the "New components" row lists; it holds no public API beyond the hover.
- **C-8 Go to Definition stays synchronous off the shader path.** `EligianDefinitionProvider.getDefinition` returns `MaybePromise<LocationLink[] | undefined>` and is synchronous today (`lsp/eligian-timeline-providers.ts:43-65`). Only the shader branch returns a promise (it stats the file); the timeline and CSS branches stay synchronous.
- **C-9 The completion filter hooks `getReferenceCandidates`.** `@` completion is Langium's cross-reference completion: `completionForCrossReference` builds a synthetic node `{ $type, $container: context.node, $containerProperty }` when the reference is on a node not yet parsed and calls `getReferenceCandidates(refInfo, context)` (`completion-provider.js:305-345`, `:357-358`). `EligianCompletionProvider` does not override it today (Grep: no hit in `packages/language/src`). The override filters there; `isInRendererOptions` walks `$container`, which the synthetic node has.
- **C-10 One CLI fixture for SC-012, SC-013, SC-014, SC-017 and SC-018.** SC-012 describes its fixture without naming a directory, and SC-014, SC-017 and SC-018 say "the SC-012 fixture". The spec's "New components" lists the CLI fixture `__fixtures__/shaders-smoke/`. One directory serves all five: phase 3's `renderers-smoke` (`cli/src/__tests__/__fixtures__/renderers-smoke/`) plus `dots.frag`, `import frag from "./dots.frag"`, `{ frag: @frag }` as `rendererOptions`, and a host `setup` that writes the first line of `context.options.frag` into `#shader-line` and the whole text to `window.__dotsFrag`. Both go through `context.canvas.ownerDocument` / `.defaultView`, so the window is the jsdom window in smoke (Node, `smoke/dom-environment.ts`) and in the bundle (evaluated inside it). The other CLI fixtures are `__fixtures__/shaders-missing/` (SC-008) and `__fixtures__/shaders-lint/` (SC-011's real-entry case).
- **C-11 Skipped spawned tests are not passes.** The spawned-server tests in `mcp-stdout.spec.ts` run as `test.skipIf(!built)` (`:215`, `:298`), and the real-entry tests need a fresh `bin/cli.js` build. `pnpm -C packages/cli build` runs before every group that has a real-entry or spawned test, and compliance quotes the vitest line that shows them run (not `skipped`).
- **C-12 `templatesPath` escapes the dot.** `eligianMapPath` uses `/.json$/i` (`cli-options.ts:50-52`), where the unescaped `.` matches any character. `templatesPath` uses `/\.json$/i`; `eligianMapPath` is not changed in this phase.
- **C-13 The sidecar note goes to stderr.** The two existing success lines of a file compile, `✓ Compiled …` and `✓ Eligian map → …`, go to stdout through `console.log` (`main.ts:262-273`). D4 and FR-015 say the sidecar note goes to stderr, and SC-017 measures stderr: the sidecar line uses `console.error`. The other two lines are not moved.
- **C-14 Two tests enumerate the asset error tags.** `errors/__tests__/exhaustive-matching.spec.ts` switches over the `AssetError` tags with a `never` default (`:70`, `:119`), so `pnpm typecheck:tests` fails until it has a `'ShaderImportError'` case. `__tests__/asset-import-validator-codes.spec.ts` lists one row per tag (`ERRORS`, `:35-61`) and gains a `ShaderImportError` row (`shader-import-error`). These edits add cases; no existing expectation changes.
- **C-15 SC-002's named-import case needs a real directory.** `import shader from "./a.html"` is read from disk relative to the source file; the phase 2 / 3 cases write `a.html` and `styles.css` to a temp directory and compile with `{ sourceUri }` (`__tests__/keyword-identifiers.spec.ts:155-177`). The `shader as a name` describe follows that pattern for the import case.
- **C-16 typegraph misses the golden inputs.** `ts_module_exports` on `cli/src/__tests__/bundler/entry-point-golden-inputs.ts` returned no exports; Grep finds `ENTRY_POINT_GOLDEN_CONFIG` (`:9`), `ENTRY_POINT_GOLDEN_OPERATIONS` (`:45`) and `ENTRY_POINT_GOLDEN_HOST` (`:54`), imported by `runtime-bundler.spec.ts:26-30`. The golden test (`runtime-bundler.spec.ts:497-511`) is reused as it is.
- **C-17 `layout` / `as html` on a shader is still loaded as HTML until validation stops it.** `layout "./globe.frag"` makes `loadProgramAssets` read the file as the `layoutTemplate` (`compiler-integration.ts:215-217`), and `as html` makes it an HTML import that the constant folder inlines (`isHtmlImport`, `program-helpers.ts:115-117`). The compile never gets there: `parseSource` runs the Langium validation and fails on any error (`compile-file.ts:267-283`), so `shader-file-as-html` (an error) stops every compile route before the transform. No loader change is needed for FR-009.

## Spec amendments required before tasks.md (gate)

The build stage's compliance check reads FR / SC text verbatim, so the plan stage amends spec.md first, each recorded in spec.md's "Review notes" with its C-number.

- **A-1 (edge cases; C-1).** In "Stale caches", "The generated AST is committed with the grammar change; `pnpm build` rebuilds `dist/docs` (the new overlays)." becomes "The generated AST is not committed (`.gitignore:8`); `pnpm langium:generate`, and every `pnpm build` through the language package's `generate` script, regenerates it; `pnpm build` also rebuilds `dist/docs` (the new overlays)."
- **A-2 (FR-004, SC-001; C-2).** FR-004's bullet list gains: "Typir's `AssetType` (`type-system-typir/types/typir-types.ts:17`) gains `'shader'`, and `inferAssetTypeFromExtension` (`type-system-typir/utils/asset-type-inferrer.ts:32`), which Typir's named-import inference uses (`type-system-typir/inference/import-inference.ts:121-125`), maps `frag`, `vert` and `glsl` to `'shader'` (its `'html'` default for other extensions is unchanged), so a shader import is `Import<shader>` to Typir." SC-001 gains: "In `type-system-typir/inference/__tests__/inference-resolves-types.spec.ts`, the `NamedImport` of `import f from "./globe.frag"` infers the resolved type `Import<shader>`; in `type-system-typir/utils/__tests__/asset-type-inferrer.spec.ts`, `inferAssetTypeFromExtension` gives `'shader'` for `./a.frag`, `./a.vert`, `./a.glsl` and `./A.FRAG`."

## Project structure

### Documentation (this phase)

```text
specs/060-canvas-rendering/phase-4-shaders/
├── spec.md          # amended by A-1, A-2 before tasks.md
├── plan.md          # this file
├── tasks.md         # next stage
└── compliance.md    # build stage (SC-016 (c) recorded `pending user`, R-6)
```

### Source code (touched or new)

```text
packages/language/
├── src/eligian.langium                                      # edit: AssetType, Identifier, ActionName, comments
├── src/generated/{ast,grammar}.ts                            # regenerated (gitignored), never hand-edited
├── syntaxes/eligian.tmLanguage.json                          # edit: shader in the asset-type pattern (:141-144)
├── src/utils/asset-type-inference.ts                         # edit: AssetType + EXTENSION_MAP
├── src/utils/program-helpers.ts                              # edit: isShaderImport, getShaderImports
├── src/utils/shader-imports.ts                               # NEW: shaderTemplateName, stripBom, isInRendererOptions, buildShaderTemplates, TEMPLATE_PREFIX
├── src/type-system-typir/types/{typir-types,import-type}.ts  # edit: 'shader' in the unions (A-2, FR-004)
├── src/type-system-typir/utils/asset-type-inferrer.ts        # edit: frag/vert/glsl → shader (A-2)
├── src/type-system-typir/inference/import-inference.ts       # edit: inferAssetTypeFromKeyword's return type
├── src/type-system-typir/validation/import-validation.ts     # edit: no asset-type-conflict for (as html, shader file)
├── src/eligian-scope-provider.ts                             # edit: shader imports in the VariableReference scope
├── src/compiler/constant-folder.ts                           # edit: template: constants
├── src/compiler/types/eligius-ir.ts                          # edit: EligiusIR.templates
├── src/compiler/ast-transformer.ts                           # edit: templates beside host
├── src/compiler/pipeline.ts                                  # edit: templates in three results
├── src/compiler/eligius-lint.ts                              # edit: templates parameter
├── src/errors/{asset-errors,formatters,type-guards,index}.ts # edit: ShaderImportError
├── src/asset-loading/{asset-validation-service,compiler-integration}.ts  # edit: 'shader' cases; AssetLoadingResult.shaderTexts (C-6)
├── src/validators/program/asset-import-validator.ts           # edit: ASSET_ERROR_CODES row
├── src/validators/shader-validator.ts                        # NEW: ShaderValidator
├── src/validators/{import-validator,timeline-validator}.ts   # edit: forwarders (C-3)
├── src/validators/codes.ts                                   # edit: three codes
├── src/eligian-validator.ts                                  # edit: register two checks
├── src/eligian-completion-provider.ts                        # edit: getReferenceCandidates override
├── src/lsp/eligian-timeline-providers.ts                     # edit: shader path → file link
├── src/hover/hover-builders.ts                               # edit: inferAssetType first; buildShaderImportHover
├── src/hover/shader-head.ts                                  # NEW: readShaderHead (C-7)
├── src/eligian-hover-provider.ts                             # edit: shader import / reference branch
└── src/**/__tests__/                                         # new + edited specs (Test plan)

packages/cli/
├── src/compile-file.ts                                       # edit: CompileResult.templates
├── src/cli-options.ts                                        # edit: templatesPath
├── src/main.ts                                               # edit: sidecar in compileFileCLI
├── src/check/lint.ts                                         # edit: Pick + names
├── src/bundler/{types,index,runtime-bundler}.ts              # edit: templates through to the entry
├── src/smoke/{smoke-runner,smoke-command}.ts                 # edit: SmokeOptions.templates
├── src/mcp/tools/compile.ts                                  # edit: schemas, views, DESCRIPTION
├── src/mcp/knowledge/curriculum/diagnostics/{shader-import-error,shader-outside-renderer-options,shader-file-as-html}.md  # NEW
└── src/__tests__/                                            # new + edited specs, fixtures (Test plan)

packages/extension/
├── src/extension/preview/{CompilationService,EligiusEngineService,PreviewPanel}.ts  # edit
├── media/preview.ts                                          # edit: EngineInit.templates
└── src/language/eligius-lint.ts                              # edit: names to the lint

examples/canvas-globe/{main.eligian,host.ts,globe.frag,layout.html,styles.css}   # NEW (FR-027)
CHANGELOG.md                                                  # edit: one Unreleased entry (FR-025)
```

`packages/extension/syntaxes/` is a build copy (`packages/extension/package.json:303`, `build:prepare`) and is not edited. `dev/dev-server.ts`, `dev/host-module.ts`, `mcp/tools/smoke.ts`, `mcp/tools/project.ts`, `media/host-registrations.ts` and `lsp/eligian-document-symbol-provider.ts` need no edit (FR-012, FR-013, FR-022, SC-023).

## Module design

### 1. Grammar: `language/src/eligian.langium` (FR-001, FR-002)

Verified today: `NamedImport: 'import' name=Identifier 'from' path=STRING ('as' assetType=AssetType)?;` (`:232-233`), `AssetType returns string: 'html' | 'css' | 'media';` (`:243-244`), `ActionName returns string: ID | 'play' | … | 'init' | 'renderer';` (`:509-511`), `VariableReference: '@' variable=[VariableDeclaration:Identifier];` (`:922-923`), `Identifier returns string: ID | 'array' | 'as' | … | 'init' | 'renderer';` (`:1018-1027`), `FeatureName returns string: Identifier | 'action' | …` (`:1035-1039`), `Library: 'library' name=ID (imports += LibraryImport)* (actions += ActionDefinition)*` (`:66-67`).

```langium
/** … shader - GLSL shader source (.frag, .vert, .glsl), delivered to a renderer as a template */
AssetType returns string:
    'html' | 'css' | 'media' | 'shader';
```

`| 'shader'` is appended to `ActionName` (`:511`) and `Identifier` (`:1027`, so `FeatureName` too); the comment above `Identifier` (`:991-1017`) lists `shader` among the contextual keywords ("names an asset type only after `as` in a named import"); the `NamedImport` comment gains `import globeFrag from './globe.frag'`. No LL conflict: `shader` is a keyword only at the `AssetType` position, after `as`; everywhere else it is read through `Identifier` / `ActionName`. Langium gives `ID` the longer alternative, so `shaderX` stays one `ID`.

Generated (`pnpm langium:generate`; C-1): `export type AssetType = 'css' | 'html' | 'media' | 'shader';` (today `generated/ast.ts:242`). `RESERVED_KEYWORDS` (`validators/validation-constants.ts:18`, `type-system-typir/types/typir-types.ts:26`) and `NAME_RULES` (`eligian-completion-provider.ts:57-62`) are unchanged (FR-002).

### 2. Editor (FR-003)

- `packages/language/syntaxes/eligian.tmLanguage.json:141-144`: `"match": "(?<![\\w.])(?:html|css|media|shader)(?![\\w])"`. `textmate-grammar.spec.ts` derives the keyword set from the grammar and fails until `shader` is scoped.
- Keyword completion after `as `: no code. `AssetType` is not in `NAME_RULES`, so `filterKeyword` (`eligian-completion-provider.ts:99-105`) keeps the keyword.
- Formatter: no code (`as` is in `SPACED_KEYWORDS`, `lsp/format-rules.ts:45-47`).
- Cheatsheet: regenerated by `generate:knowledge` (`packages/cli/package.json:48`); "names every grammar keyword" in `mcp-knowledge.spec.ts` covers it.

### 3. Asset-type inference and the unions (FR-004, A-2)

Existing, verified: `inferAssetType(path: string | undefined): AssetType | undefined` (`utils/asset-type-inference.ts:56`; `ts_module_exports`: the module's only export), local `type AssetType = 'html' | 'css' | 'media'` (`:15`), `EXTENSION_MAP` (`:23-31`).

```ts
type AssetType = 'html' | 'css' | 'media' | 'shader';
const EXTENSION_MAP: Record<string, AssetType> = {
  html: 'html', css: 'css', mp4: 'media', webm: 'media', mp3: 'media', wav: 'media',
  // .ogg intentionally excluded - ambiguous (could be audio or video)
  frag: 'shader', vert: 'shader', glsl: 'shader',
};
```

The unions that gain `'shader'` (typecheck finds any that is missed, because `generated/ast.ts`'s `AssetType` widens):

- `ImportInfo.assetType` and `inferImportAssetType`'s return type: `'html' | 'css' | 'media' | 'json' | 'shader'` (`asset-loading/compiler-integration.ts:72-79`, `:275-277`);
- `AssetValidationService.validateAsset(assetType, absolutePath, sourcePath, relativePath): AssetError[]` and `buildMissingFileError` (`asset-loading/asset-validation-service.ts:46-51`, `:106-111`);
- `ImportTypeProperties.assetType` (`type-system-typir/types/import-type.ts:29`), `inferAssetTypeFromKeyword`'s return type (`type-system-typir/inference/import-inference.ts:35-37`), Typir's `AssetType` (`type-system-typir/types/typir-types.ts:17`, A-2);
- `inferAssetTypeFromExtension` (`type-system-typir/utils/asset-type-inferrer.ts:32`) gains `case 'frag': case 'vert': case 'glsl': return 'shader';` (A-2).

`validateAssetType` (`validators/asset-type-validator.ts:52-90`) needs no edit: `inferAssetType` now returns `'shader'`, so no `UNKNOWN_EXTENSION`.

### 4. Shader imports: `language/src/utils/shader-imports.ts` (NEW) + `utils/program-helpers.ts` (FR-005, FR-006, FR-007, FR-010, FR-028)

Reused, verified: `isHtmlImport(imp: NamedImport): boolean` (`utils/program-helpers.ts:115-117`), `getHTMLImports(program: Program): NamedImport[]` (`:125-127`), `getImports(program)` (same module, imported at `compiler-integration.ts:23`); `canvasRendererArgument(call: OperationCall): Expression | undefined` (`validators/operation-call/renderer-validator.ts:24-29`, keys on `getOperationCallName(call) === 'addController'` and a `"CanvasController"` string literal at `args[0]`; already imported into `utils/` by `utils/library-renderers.ts:19`, the precedent for this direction); generated guards `isObjectLiteral`, `isObjectProperty`, `isArrayLiteral`, `isOperationCall` (`ObjectLiteral` / `ObjectProperty` / `ArrayLiteral`, `eligian.langium:973-988`; `OperationCall`, `:585-586`).

In `program-helpers.ts` (FR-006, C-4):

```ts
/** Whether a named import is a shader (explicit `as shader`, or a .frag / .vert / .glsl path). */
export function isShaderImport(imp: NamedImport): boolean;
//   (imp.assetType ?? inferAssetType(imp.path)) === 'shader'
export function getShaderImports(program: Program): NamedImport[];
//   getImports(program).filter(isNamedImport).filter(isShaderImport)
```

`utils/shader-imports.ts` (pure, no services, no I/O):

```ts
import { posix } from 'node:path';
export { getShaderImports, isShaderImport } from './program-helpers.js';

export const TEMPLATE_PREFIX = 'template:';
const NAME_PREFIX = 'shader/';

/** D3 / FR-005: `shader/` + the import path, `\` → `/`, POSIX-normalised; leading `..` kept. */
export function shaderTemplateName(importPath: string): string;
//   NAME_PREFIX + posix.normalize(importPath.replace(/\\/g, '/'))
//   './globe.frag' → 'shader/globe.frag'; '../shared/noise.glsl' → 'shader/../shared/noise.glsl'

/** FR-010: one leading U+FEFF removed; every other character kept. */
export function stripBom(text: string): string;
//   text.charCodeAt(0) === 0xfeff ? text.slice(1) : text

/**
 * FR-007 / FR-028: `node` is inside the object literal that is argument 3 (rendererOptions)
 * of addController("CanvasController", …), at any depth through object values and array
 * elements. Every other container (a binary expression, a const, a condition, another
 * argument, an argument 3 that is not an object literal) answers false. Works on Langium's
 * synthetic completion node (it only follows $container).
 */
export function isInRendererOptions(node: AstNode): boolean;

/**
 * FR-010 / FR-029: the templates map of a program, from the asset loader's shaderTexts
 * (import path → text, C-6; never the name-keyed importMap, whose `layout` / `styles` /
 * `provider` / `locales` keys a default import can overwrite): for each shader import,
 * shaderTexts[imp.path]; one entry per distinct template name (the first import wins),
 * BOM-stripped, keys in import order; undefined when shaderTexts is absent or no shader
 * import's text was loaded.
 */
export function buildShaderTemplates(
  program: Program,
  shaderTexts: Readonly<Record<string, string>> | undefined
): Readonly<Record<string, string>> | undefined;
```

`isInRendererOptions`: `let child = node; let parent = node.$container;` then, while `parent` is an `ObjectProperty` whose `value` is `child`, or an `ObjectLiteral`, or an `ArrayLiteral`, step up (`child = parent; parent = parent.$container`). At the end, true only when `isObjectLiteral(child) && isOperationCall(parent) && child.$containerProperty === 'args' && child.$containerIndex === 3 && canvasRendererArgument(parent) !== undefined`. An `ObjectProperty` reached through its key never occurs: the key is a `FeatureName | STRING` value, not a node (`eligian.langium:976-977`).

### 5. `@` scope and constant map (FR-006, FR-008)

- `EligianScopeProvider.getScopeForVariableReference` (`eligian-scope-provider.ts:292-315`) takes its imports from the private `getHTMLImports(node)` (`:349-370`), which filters with `isHtmlImport` (`:367`). The filter becomes `imp => isHtmlImport(imp) || isShaderImport(imp)` and the method is renamed `getReferenceableImports` (doc comment: HTML and shader imports). Library documents still return `[]` (`:353-355`). Nothing else changes: a description per named import, local variables after them (`:305-312`).
- `buildConstantMapWithFailures(program: Program): ConstantMapResult` (`compiler/constant-folder.ts:78`) gains, after the HTML loop (`:83-110`, C-5):

  ```ts
  for (const shader of getShaderImports(program)) {
    if (!shader.name) continue;
    map.set(shader.name, {
      name: shader.name,
      value: TEMPLATE_PREFIX + shaderTemplateName(shader.path),
      type: 'string',
      declaration: shader,              // resolveConstant matches the linked declaration
      sourceLocation: extractSourceLocation(shader),
    });
  }
  ```

  `ConstantValue` (`compiler/types/constant-folding.ts:31-72`: `name`, `value: JsonValue`, `type`, `declaration?: AstNode`, `sourceLocation?`). The `VariableReference` case returns the constant's value (`compiler/transformers/expression-transformer.ts:90-112`, through `resolveConstant`, `compiler/expression-evaluator.ts:192`). Program-level shader names are then filtered out of `globalData` like the HTML ones (`variableDeclarations` excludes `constantMap` names, `ast-transformer.ts:130-132`).
- Duplicate names and repeated paths keep their existing diagnostics (FR-008): `checkNamedImportNames` / `checkImportNameCollisions` run unchanged (`eligian-validator.ts:116`, `:120`).

### 6. `ShaderValidator`: `language/src/validators/shader-validator.ts` (NEW; FR-007, FR-009, FR-023)

Reused: `isInRendererOptions`, `isShaderImport` (module 4); `inferAssetType` (module 3); `diagnosticCode<const C extends DiagnosticCode>(code: C): C` (`validators/codes.ts:217`; `DiagnosticCode = keyof typeof SOURCES`, `:193`); generated `isNamedImport`, `isVariableReference`; the accept shape `{ node, property?, code }` of `checkTimeConstantReference` (`validators/timeline-validator.ts:406-412`).

```ts
export class ShaderValidator {
  /** FR-007: a reference to a shader import outside rendererOptions → shader-outside-renderer-options on the reference. */
  checkShaderReference(ref: VariableReference, accept: ValidationAcceptor): void;
  /** FR-009: `layout "<shader path>"` (on path) and `import x from "<shader path>" as html` (on assetType) → shader-file-as-html. */
  checkShaderAsHtml(node: DefaultImport | NamedImport, accept: ValidationAcceptor): void;
}

export const shaderOutsideRendererOptionsMessage = (name: string): string =>
  `The shader import '${name}' can only be used inside the rendererOptions object of ` +
  `addController("CanvasController", …): templates are not sanitised and must only reach a renderer`;
```

`checkShaderReference`: `const target = ref.variable?.ref; if (!isNamedImport(target) || !isShaderImport(target)) return; if (isInRendererOptions(ref)) return;` then `accept('error', shaderOutsideRendererOptionsMessage(target.name), { node: ref, code: diagnosticCode('shader-outside-renderer-options') })` (range = the reference, SC-006). `checkShaderAsHtml`: `DefaultImport` with `type === 'layout'` and `inferAssetType(path) === 'shader'` → on `property: 'path'`, message `"<path>" is a shader: a shader file can only be imported as a shader and used in rendererOptions, never as HTML`; `NamedImport` with `assetType === 'html'` and `inferAssetType(path) === 'shader'` → the same on `property: 'assetType'`. Every other import returns.

Codes (FR-023): `'shader-import-error': 'validator'`, `'shader-outside-renderer-options': 'validator'`, `'shader-file-as-html': 'validator'` in `SOURCES` (`validators/codes.ts:20`, beside `'media-import-error'`, `:136`). They land in task group 3, before modules 6 and 7 are built: `ASSET_ERROR_CODES` is typed `Record<AssetError['_tag'], DiagnosticCode>` (`validators/program/asset-import-validator.ts:23`) and `DiagnosticCode = keyof typeof SOURCES` (`codes.ts:193`), so module 7's row does not typecheck until `'shader-import-error'` is in `SOURCES`, and groups 4 and 5 then never both edit `codes.ts`.

Registration (C-3): `TimelineValidator` (`validators/timeline-validator.ts:55`) gains `private readonly shaders = new ShaderValidator()` and `checkShaderReference(node, accept) { this.shaders.checkShaderReference(node, accept); }`; `timelineChecks.VariableReference` (`eligian-validator.ts:161`) becomes `[v.timeline.checkTimeConstantReference, v.timeline.checkShaderReference]`. `ImportValidator` (`validators/import-validator.ts:21-32`) gains the same collaborator and `checkShaderAsHtml`; `importChecks.DefaultImport` (`:139`) becomes `[v.imports.checkImportPath, v.imports.checkShaderAsHtml]` and `NamedImport` (`:140-143`) gains `v.imports.checkShaderAsHtml`.

One diagnostic for `as html` on a shader (FR-009): Typir's `asset-type-conflict` check (`type-system-typir/validation/import-validation.ts:93-118`) returns early when `node.assetType === 'html' && inferredType === 'shader'`; `as css` / `as media` on a shader still warn there.

### 7. Missing file: `ShaderImportError` (FR-018)

Existing, verified: `type AssetError = HtmlImportError | CssImportError | CssParseError | MediaImportError | LocalesImportError` (`errors/asset-errors.ts:143-148`); `MediaImportError = FileImportErrorBase & { readonly _tag: 'MediaImportError' }` (`:107-109`); `makeImportError` (`:164-169`, module-private); `createMediaImportError(params: { filePath; absolutePath; message; location; hint? }): MediaImportError` (`:238-246`).

```ts
// errors/asset-errors.ts
export type ShaderImportError = FileImportErrorBase & { readonly _tag: 'ShaderImportError' };
export type AssetError = … | LocalesImportError | ShaderImportError;
export function createShaderImportError(params: {
  filePath: string; absolutePath: string; message: string; location: SourceLocation; hint?: string;
}): ShaderImportError;   // makeImportError('ShaderImportError', params)

// errors/type-guards.ts (beside isMediaImportError, :248-250)
export function isShaderImportError(error: unknown): error is ShaderImportError; // hasTag(error, 'ShaderImportError')
// isAssetError (:283-291) gains `|| isShaderImportError(error)`
```

- `errors/formatters.ts:111-115`: `case 'ShaderImportError':` joins the case list that returns `` `${baseMessage} (${error.filePath})` ``.
- `errors/index.ts`: `ShaderImportError` beside the type exports (`:58-65`), `createShaderImportError` beside the constructors (`:68-74`), `isShaderImportError` in the guard list (`:140-160`).
- `AssetValidationService.validateAsset` (`asset-validation-service.ts:46-98`): the `fileExists` guard (`:66`) runs for `'shader'` (it excludes only `'media'`); the switch gains `case 'shader': return [];`. `buildMissingFileError` (`:106-129`) gains `case 'shader': return createShaderImportError(base);` before the media `default`. `buildLoadError` (`compiler-integration.ts:99-118`) gains the same case before its media `default`.
- `ASSET_ERROR_CODES` (`validators/program/asset-import-validator.ts:23-29`, typed `Record<AssetError['_tag'], DiagnosticCode>`, so `tsc` forces the row) gains `ShaderImportError: 'shader-import-error'`; `checkAssetLoading` (`:83-140`) reports it on the import's `path` as for the others.
- `toCliAssetError` (`cli/src/compile-file.ts:130-175`) needs no edit: every non-`CssParseError` member goes through the `FileImportErrorBase` branch (`:154-175`).
- Compile routes: `compileFile` throws the CLI `AssetError` (`compile-file.ts:293-303`) or, earlier, a `CompilationError` from the Langium validation (`:267-283`); `reportCompileError` exits with `EXIT_COMPILE_ERROR` (1) for both (`main.ts:41`, `:193-198`). `compileWithMap` fails through `assetErrorToValidationError` (`compiler/pipeline.ts:127`, `:219-228`).

### 8. Templates in the compile result (FR-010, FR-029)

Existing, verified (`ts_module_exports` on `compiler/pipeline.ts`):
- `transformAST: (program: Program, assets?: AssetLoadingResult | undefined) => Effect<EligiusIR, TransformError, never>` (`ast-transformer.ts:95`);
- `compileWithMap: (source: string, options?: CompileOptions) => Effect<{ config: IEngineConfiguration; map: EligianMap; host?: HostModule | undefined }, CompileError, never>` (`pipeline.ts:265`);
- `compileProgramWithMap: (program: Program, sourcePath: string) => Effect<{ config; map; host? }, CompileError, never>` (`:286`);
- `tryCompileProgramWithMap: (program: Program, sourcePath: string) => { config; map; host? } | undefined` (`:307`);
- `type EligiusIR = { readonly config; readonly sourceMap; readonly metadata?; readonly host? }` (`compiler/types/eligius-ir.ts:62-68`).

`typeCheck` returns the IR unchanged (`type-checker.ts:73`) and `optimize` spreads it (`optimizer.ts:91-97`), so a new IR field survives both.

```ts
// asset-loading/compiler-integration.ts (C-6)
export interface AssetLoadingResult {
  …;
  /** Shader texts as read, keyed by the import's path string; present only when a shader loaded. */
  shaderTexts?: Record<string, string>;
}
// loadProgramAssets, in the named-import branch (:242-249), beside `result.importMap[importInfo.name] = content`:
if (importInfo.assetType === 'shader') (result.shaderTexts ??= {})[importInfo.path] = content;

// eligius-ir.ts
export type EligiusIR = { …; readonly templates?: Readonly<Record<string, string>> };

// ast-transformer.ts, beside `const host = hostModuleOf(program)` (:329-333)
const templates = assets ? buildShaderTemplates(program, assets.shaderTexts) : undefined;
const result = { config, sourceMap, ...(host ? { host } : {}), ...(templates ? { templates } : {}), metadata: … };

// pipeline.ts: the result type of all three gains `templates?: Readonly<Record<string, string>>`
return { config, map: buildEligianMap(ir), ...(ir.host ? { host: ir.host } : {}),
         ...(ir.templates ? { templates: ir.templates } : {}) };
```

The map is built once, in the transform of that compile, from that compile's `assets` (local, no module state: the B3 reason at `ast-transformer.ts:99-104`). Without a source path, `loadProgram` loads no assets (`pipeline.ts:219-220`), so `templates` is absent. A program without shader imports gets `undefined` from `buildShaderTemplates`, so no key anywhere.

`compileFile` (`cli/src/compile-file.ts:247-350`; `CompileResult`, `:55-71`): `CompileResult` gains `templates?: Readonly<Record<string, string>>`; `const { config, map, templates } = compileExit.value;` (`:332`) and `...(templates ? { templates } : {})` in the returned object (`:341-349`).

### 9. Lint (FR-017)

Existing: `lintCompiledConfig(config: IEngineConfiguration, map: EligianMap, host?: HostModule | undefined): EligiusLintFinding[]` (`compiler/eligius-lint.ts:42`; `ts_references`: no TypeScript caller besides the two below), `LINT_RULES_CHECKED_BY_ELIGIAN = ['W111', 'E320']` (`:28`). Eligius: `ILintOptions.templates?: Readonly<Record<string, string>> | readonly string[]` (`node_modules/eligius/dist/lint.d.mts:6443-6447`); an unknown name throws "eligius/lint: unknown template '<name>'. <did-you-mean>" inside the lint's importer (`lint.mjs:4287-4295`).

```ts
export function lintCompiledConfig(
  config: IEngineConfiguration,
  map: EligianMap,
  host?: HostModule,
  templates?: readonly string[]
): EligiusLintFinding[];
//   lintConfiguration(config, { …, templates: templates ?? [] })
```

Callers (Grep: the only two; `ts_references` of `lintCompiled`: `check/check-command.ts:149`):
- `lintCompiled(file: string, compiled: Pick<CompileResult, 'config' | 'map' | 'host' | 'templates'>): CheckDiagnostic[]` (`cli/src/check/lint.ts:12-18`) passes `Object.keys(compiled.templates ?? {})`;
- `lintDocument` (`packages/extension/src/language/eligius-lint.ts:44-51`) passes `Object.keys(compiled.templates ?? {})` from `tryCompileProgramWithMap`.

`LINT_RULES_CHECKED_BY_ELIGIAN` is unchanged. `locateConfigPath` (`compiler/eligian-map.ts:323-360`) walks the JSON path down to the operation index and returns the operation's location, so a finding at `…startOperations[1].operationData.rendererOptions.b` lands on the `addController` call.

### 10. Completion filter: `language/src/eligian-completion-provider.ts` (FR-028, C-9)

```ts
protected override getReferenceCandidates(
  refInfo: ReferenceInfo,
  context: CompletionContext
): Stream<AstNodeDescription> {
  const candidates = super.getReferenceCandidates(refInfo, context);
  if (refInfo.container.$type !== 'VariableReference') return candidates;
  const allowed = isInRendererOptions(refInfo.container);
  return candidates.filter(d =>
    allowed || !(d.node && isNamedImport(d.node) && isShaderImport(d.node)));
}
```

The scope's descriptions carry their `node` (`this.descriptions.createDescription(imp, imp.name, document)`, `eligian-scope-provider.ts:305-308`). HTML imports and variables are never filtered. The same predicate is the validator's: both `ShaderValidator` (module 6) and this override import `isInRendererOptions` from `utils/shader-imports.ts`, never a copy. SC-024 proves it with a module mock, not a spy: `vi.spyOn` on an ESM named export does not intercept a binding another module has already imported, whereas `vi.mock('../utils/shader-imports.js', …)` replaces the module for every importer in the test's graph (Test plan, row FR-028 / SC-024).

### 11. Go to Definition: `language/src/lsp/eligian-timeline-providers.ts` (FR-019, C-8)

Reused: `resolveImportPathToUri(documentUri: string, rawPath: string): string` (`utils/path-utils.ts:115`), `uriToFsPath(uri: string): string` (`:142`); `CstUtils.findLeafNodeAtOffset`, `GrammarUtils.findNodeForProperty`.

```ts
/** The shader NamedImport whose path string holds the position, with that string's CST node. */
function shaderPathAt(document: LangiumDocument, position: Position):
  { readonly importNode: NamedImport; readonly pathNode: CstNode } | undefined;

// in getDefinition, first:
const shader = shaderPathAt(document, params.position);
if (shader) return this.shaderDefinition(document, shader, params, cancelToken);
// …timeline and CSS branches unchanged…

private async shaderDefinition(…): Promise<LocationLink[] | undefined> {
  const targetUri = resolveImportPathToUri(document.uri.toString(), shader.importNode.path);
  const isFile = await stat(uriToFsPath(targetUri)).then(s => s.isFile(), () => false);
  if (!isFile) return super.getDefinition(document, params, cancelToken);
  const zero = { start: { line: 0, character: 0 }, end: { line: 0, character: 0 } };
  return [{ originSelectionRange: shader.pathNode.range, targetUri, targetRange: zero, targetSelectionRange: zero }];
}
```

`stat` from `node:fs/promises`. Other imports fall through to the existing code (D-8). `@f` → the `NamedImport` through Langium's default (no code).

### 12. Hover (FR-020, FR-021; C-7)

- `buildImportHover(importNode: DefaultImport | NamedImport): Hover | undefined` (`hover/hover-builders.ts:309-358`): the named-import branch without `as` (`:323-342`) becomes `assetType = inferAssetType(path) ?? fallbackAssetType(getFileExtension(path))` with `fallbackAssetType`: `htm` → `html`, `ogg` → `media`, `json` → `json`, else `unknown` (`getFileExtension(path: string): string`, `utils/path-utils.ts:37`).
- New in `hover-builders.ts`:

  ```ts
  export interface ShaderHead { readonly lines: readonly string[]; readonly more: boolean }
  export const SHADER_HOVER_LINES = 10;
  /** "### Import<shader>", File, Template, then the first lines in a ```glsl fence (or "File not found"). */
  export function buildShaderImportHover(importNode: NamedImport, head: ShaderHead | undefined): Hover;
  ```

  The fence is always ```` ```glsl ```` / ```` ``` ```` (FR-020; no fence widening: no FR asks for it and GLSL has no backtick token). `…` follows the fence when `head.more`.
- `hover/shader-head.ts` (NEW): `export async function readShaderHead(absolutePath: string, maxLines = SHADER_HOVER_LINES): Promise<ShaderHead | undefined>`: `readFile(absolutePath, 'utf8')` from `node:fs/promises`, `stripBom`, split on `/\r?\n/`, first `maxLines` lines, `more` when there are more; `undefined` on any error (missing, a directory, unreadable). Nothing is cached.
- `EligianHoverProvider.getHoverContent` (`eligian-hover-provider.ts:104-245`): before the default-import branch (`:169-173`) and the operation-call branch (`:182`), a shader branch: `const target = AstUtils.getContainerOfType(leaf, isNamedImport) ?? AstUtils.getContainerOfType(leaf, isVariableReference)?.variable?.ref;` and, when `isNamedImport(target) && isShaderImport(target)`, `return buildShaderImportHover(target, await readShaderHead(resolveImportRelativePath(target.path, dirname(AstUtils.getDocument(target).uri.fsPath))))` (`resolveImportRelativePath(rawPath: string, docDir: string): string`, `path-utils.ts:87`). The reference branch therefore wins over the `addController` operation hover around it.

### 13. Outline (FR-022)

No edit: `lsp/eligian-document-symbol-provider.ts:195-200` already writes `import "<path>"` plus ` as <assetType>`.

### 14. CLI compile and the sidecar: `cli/src/cli-options.ts`, `cli/src/main.ts` (FR-015, R-3, C-12, C-13)

```ts
// cli-options.ts, beside eligianMapPath (:50-52)
/** D4: where a plain compile writes the templates for `story.json`: `story.templates.json`. */
export function templatesPath(outputPath: string): string;
//   `${outputPath.replace(/\.json$/i, '')}.templates.json`
```

`compileFileCLI` (`main.ts:219-280`), after the `--check` return (`:241-246`):
- `outputPath === '-'`: `console.log(result.json)` as today; then, when `result.templates` has `n > 0` entries and not `--quiet`, `console.error(chalk.yellow(\`${n} shader template(s) not written: '-o -' has no file to write them next to; use -o <file> or --bundle\`))`; exit 0.
- file output, after the JSON and the optional Eligian map: when `result.templates` exists, `const sidecar = templatesPath(outputPath); await fs.writeFile(sidecar, options.minify ? JSON.stringify(result.templates) : JSON.stringify(result.templates, null, 2), 'utf-8');` and, unless `--quiet`, `console.error(chalk.green(\`✓ Shader templates → ${sidecar} (register them as the importer's templates)\`))`.
- No templates: nothing written, nothing printed. No file is deleted.

`validateOptionCombination` (`cli-options.ts:28-44`) is unchanged.

### 15. Bundle and `eligian dev` (FR-011, FR-012)

Existing: `generateEntryPoint(config: IEngineConfiguration, allOperations: string[], host?: HostModule): string` (`bundler/runtime-bundler.ts:162-279`); the importer lines are built in `[...map('operations', …), …, ...(hostRenderers.length > 0 ? map('renderers', [], hostRenderers) : [])]` and pushed with two more spaces (`:226-238`); `bundleRuntime(config: RuntimeBundleConfig): Effect<string, RuntimeBundleError>` destructures `host` and calls `generateEntryPoint(eligiusConfig, usedOperations, host)` (`:295-302`); `RuntimeBundleConfig` (`bundler/types.ts:527-570`); `createBundle` passes `host: compileResult.host` (`bundler/index.ts:250-258`).

```ts
export function generateEntryPoint(
  config: IEngineConfiguration,
  allOperations: string[],
  host?: HostModule,
  templates?: Readonly<Record<string, string>>
): string;

/** The `templates:` lines of createImporter, names sorted; none for an empty or absent map. */
function templateLines(templates: Readonly<Record<string, string>> | undefined): string[];
//   const sorted = Object.fromEntries(Object.keys(templates).sort().map(k => [k, templates[k]]));
//   const json = JSON.stringify(sorted, null, 2).split('\n');
//   [`  templates: ${json[0]}`, ...json.slice(1, -1).map(l => `  ${l}`), `  ${json[json.length - 1]},`]
```

`...templateLines(templates)` is appended after the renderers entry in the array at `:226-235`. JSON string escaping keeps each source on one line. `RuntimeBundleConfig.templates?: Readonly<Record<string, string>>`; `bundleRuntime` destructures it and passes it on; `createBundle` passes `templates: compileResult.templates`. The asset rewrite (`rewriteConfigAssetRefs`, `bundler/asset-collector.ts:407-416`) maps only media references and `loadJson` urls (`:302-312`), so the `template:` strings pass through; `bundle.js` is a separate file (`<script type="module" src=…>`, `bundler/html-generator.ts:120`), so a shader text never sits in HTML.

`eligian dev`: no code (FR-012). `startDevServer` builds with `createBundle` (`dev/dev-server.ts:226-231`), watches the root recursively (`:301-305`), ignores only `IGNORED` (`:113`), and a change that is not all `.css` reloads (`:265`).

### 16. Smoke (FR-013)

`SmokeOptions` (`smoke/smoke-runner.ts:104-138`) gains `readonly templates?: Readonly<Record<string, string>>` (doc: "the program's shader templates (compileFile's `templates`), registered with the engine"). At `:246`: `const resources = mergeRegistrations({ ...registrations, ...(options.templates ? { templates: options.templates } : {}) }, options.registrations);` — `mergeRegistrations(host: Partial<HostRegistrations>, test?)` takes `Partial<HostRegistrations>` (`:436-447`), whose interface has no `templates` (`dev/host-module.ts:15-21`), so its first parameter type widens to `Partial<HostRegistrations> & Pick<IEligiusResourceRegistrations, 'templates'>` (the body already reads `templates` through `RESOURCE_KINDS`, `:424-431`). The single `createEngine` (`:247-250`) serves the walk, the scenario and the determinism engines.

`smokeFile` (`smoke/smoke-command.ts:129-142`): `const { config, map, host, program, templates } = await compileFile(file);` and `templates` in the options. `eligian_smoke` runs `bin/cli.js smoke` in a child (`mcp/tools/smoke.ts:311-323`): no change. A missing template makes `createEngine` throw ("Unable to resolve placeholder …", `ef.mjs:8503-8510`), caught as one `smoke-run-failed` problem (`smoke-runner.ts:406-414`), which SC-013's control case measures.

### 17. `eligian_compile` (FR-016)

Existing (`mcp/tools/compile.ts`): `DESCRIPTION` (`:55-68`), `Summary` (`:97-105`), `Success` (`:124-139`), `viewOf` (`:152-153`), `summaryOf(compiled: CompileResult)` (`:203-224`), the handler's `full` branch (`:522-532`) and `summary` branch (`:533-545`). `Schema.Record(Schema.String, …)` is already used there (`operations`, `:102`).

- `Summary` gains `templates: Schema.optionalKey(Schema.Array(Schema.String))`; `summaryOf` adds `...(compiled.templates ? { templates: Object.keys(compiled.templates).sort() } : {})`.
- `Success` gains `templates: Schema.optionalKey(Schema.Record(Schema.String, Schema.String))`; the `full` branch adds `...(compiled.templates ? { templates: { ...compiled.templates } } : {})`.
- The `fragment` view is unchanged (neither key).
- `DESCRIPTION` gains one sentence: "A program with shader imports lists its template names as `summary.templates`; `view: \"full\"` returns the `{ name: source }` map as `templates`, which the host registers as the importer's `templates`."

The result goes out as a protocol frame only (no `console.*` added); `mcp-stdout.spec.ts`'s `expectOnlyFrames` (`:75-86`) measures it.

### 18. Preview (FR-014, R-8)

- `CompilationService` (`packages/extension/src/extension/preview/CompilationService.ts`): `CompilationResult` (`:41-50`) gains `templates?: Readonly<Record<string, string>>`; `compileSource` (`:138-156`, today `const { config, map, host } = await Effect.runPromise(compileWithMap(…))`, `:144-148`) destructures `templates` too and returns `...(templates ? { templates } : {})`. This is the one preview edit the lifecycle tests cannot see (`preview-panel-lifecycle.spec.ts` replaces `CompilationService` with `vi.mock('../CompilationService.js', …)`, `:173-181`), so `compilation-service.spec.ts` tests it directly (Test plan, row FR-014 / SC-015, "CompilationService" part; FR-014's first bullet, a plan addition beside SC-015 (a) and (b)).
- `EligiusEngineService` (`EligiusEngineService.ts`): the `initialize` command payload (`:19`) gains `templates?: Readonly<Record<string, string>>`; `initialize(config: IEngineConfiguration, host?: HostPayload, templates?: Readonly<Record<string, string>>): Promise<void>` (`:115-124`) adds `...(templates ? { templates } : {})` to the payload. Its only caller is `PreviewPanel.ts:480` (Grep).
- `PreviewPanel` (`PreviewPanel.ts`): a field `private watchedShaders = new Map<string, vscode.Uri>()` beside `watchedHost` (`:119`) and a method

  ```ts
  /** FR-014: watch the shader files of the latest successful compile; saving one recompiles. */
  private watchShaders(templates: Readonly<Record<string, string>> | undefined): void;
  //   wanted = names.map(n => path.resolve(path.dirname(this.documentUri.fsPath), n.slice('shader/'.length)))
  //   unwatch every watched path not in `wanted`; watch every new one with () => this.compileAndUpdate()
  ```

  called in `compileAndUpdate` after the host is prepared (`:441-451`) on the success path only, and `engineService.initialize(resolvedConfig, host…, result.templates)` (`:480-490`). `dispose` (`:336-365`) clears `watchedShaders`; the `FileWatcher` itself is disposed there already (`:347`). `FileWatcher.watch(documentUri, callback)` / `unwatch(documentUri)` (`FileWatcher.ts:52-75`) key by `uri.toString()`. The `MediaResolver` rewrites only media extensions under media property names (`MediaResolver.ts:24-28`, `:135-215`), so `template:` strings pass through.
- Webview (`packages/extension/media/preview.ts`): `EngineInit` (`:105-108`) gains `readonly templates?: Readonly<Record<string, string>>`; `initializeEngine({ config, host, templates })` (`:110`) builds `const registrations = { ...(await hostRegistrations(host)), ...(templates && Object.keys(templates).length > 0 ? { templates } : {}) };` before `new EligiusResourceImporter(registrations)` (`:134-137`), trusted or stub host alike (R-8). The message handler (`:604-605`) passes `templates: message.payload.templates`. `media/host-registrations.ts` is unchanged.

### 19. Knowledge and CHANGELOG (FR-024, FR-025)

- `packages/cli/src/mcp/knowledge/curriculum/diagnostics/shader-import-error.md`, `shader-outside-renderer-options.md`, `shader-file-as-html.md`: front matter `code: <code>`, one `**Cause:** … **Fix:** …` paragraph ≤ 120 words, the shape of `media-import-error.md`. Contents: the missing / unreadable file and its path; the one allowed place (`rendererOptions` of `addController("CanvasController", …)`) and why (templates are not sanitised; host operations, actions and `const` are not allowed); the `layout` / `as html` rule and the fix (`import x from "./a.frag"` with no `as`).
- `CHANGELOG.md` `## Unreleased` → `### Added` (`:7-14`): one bullet "**Shader imports (spec 060 phase 4).**" naming `shader` (`.frag`, `.vert`, `.glsl`, `as shader`), `@name` compiling to `template:shader/<path>`, the templates maps of `--bundle`, `eligian dev`, `eligian smoke` and the preview, the `<out>.templates.json` sidecar of a plain compile (and `-o -`), `eligian_compile` `templates`, and the three codes.

### 20. Example and the real-engine test (FR-026, FR-027)

- `examples/canvas-globe/`: `main.eligian` (`layout "./layout.html"`, `styles "./styles.css"`, `extensions "./host.ts" { renderer Globe }`, `import globeFrag from "./globe.frag"`; `init [ selectElement("#stage") addController("CanvasController", "Globe", "globe", { fragmentShader: @globeFrag }) selectElement("#pin-point") addController("PinnedLabelController", "globe", [0, 0, 1]) selectElement("#pin-iss") addController("PinnedLabelController", "globe", "ISS") ]`; one `timeline … using raf` with `at 0s..10s [ animateParameter("globe", "rotation", 0, 360) ]`); `host.ts` (`class Globe { contextType = '2d' as const; parameterNames = ['rotation']; setup(context) {…}; render(frame) {…}; dispose() {}; setParameter(name, value) {…}; project(anchor, out) {…} }` with the methods on the prototype, `project` knowing the array anchors and `"ISS"`, `export const renderers = { Globe }`, type-only imports from `eligius`); `globe.frag`; `layout.html` (`#stage` holding `#pin-point` and `#pin-iss`, the pinned-label placement rule, hand-off H8); `styles.css`. The positional order of the two controllers is phase 1's (H2; `smoke-renderers` fixture `addController("PinnedLabelController", "dots", [0, 0, 0])`). Formatted with `node packages/cli/bin/cli.js fmt --write examples/canvas-globe/main.eligian`. `rotation` is in `parameterNames` and `setParameter` is on the prototype, or every write is a `console.error` that smoke reports (phase 3 C-13, `ef.mjs:16441-16444`).
- Real-engine test (FR-026): `cli/src/__tests__/smoke-shaders.spec.ts` on `__fixtures__/shaders-smoke/` (C-10; Test plan, SC-013).

## Data and generation

- **Grammar → AST**: `pnpm langium:generate` rewrites `language/src/generated/{ast,grammar}.ts` (gitignored, C-1; every `pnpm build` regenerates them through `generate`). Drift: `tsc` fails every narrowed consumer until regeneration (`AssetType` widens); `textmate-grammar.spec.ts` derives its keyword set from `eligian.langium`; `mcp-knowledge.spec.ts` "names every grammar keyword" checks the generated `syntax-cheatsheet`.
- **TextMate copy**: `packages/extension/syntaxes/eligian.tmLanguage.json` is written by `build:prepare` (`packages/extension/package.json:303`); not edited by hand.
- **Knowledge** (`pnpm -C packages/cli build` runs `generate:knowledge` into `dist/docs`): the three overlays join `diagnostics.md` through `DIAGNOSTIC_CODES`; drift: "no code lacks an overlay" (`mcp-knowledge.spec.ts:806`) and the overlay body cap. No chunk is added; the AGENTS.md block is unchanged (SC-020 checks it stays ≤ 8192 bytes).
- **Goldens**: none recorded. The phase 3 entry goldens (`cli/src/__tests__/bundler/__fixtures__/entry-point/{no-host,host-without-renderers}.golden.js`) are the drift test for FR-011's "byte-identical without templates" and must keep matching with no edit.
- **Registry / metadata**: untouched (no operation or controller changes).

## Test plan

Language specs use `createTestContext()` in `beforeAll` and `getErrors` / `getWarnings` filtered by diagnostic code, as their neighbours do. Program texts with `addController("CanvasController", …)` declare `extensions "./host.ts" { renderer Globe }` (the validator needs no file there: `validators/extensions-validator.ts` checks the path's form only, `:57-66`). Real-file language cases (`checkAssetLoading`, hover, definition) parse with `{ documentUri: URI.file(<fixture>).toString() }` and live in their own files. CLI real-entry tests spawn `node packages/cli/bin/cli.js` after `pnpm -C packages/cli build` (C-11).

| FR / SC | Spec file | describe / it | Assertions |
|---|---|---|---|
| FR-001, FR-004 / SC-001 (+ A-2) | `language/src/__tests__/shader-imports.spec.ts` (NEW); `utils/__tests__/asset-type-inference.spec.ts`; `utils/__tests__/program-helpers-html-imports.spec.ts`; `type-system-typir/inference/__tests__/inference-resolves-types.spec.ts`; `type-system-typir/utils/__tests__/asset-type-inferrer.spec.ts` | `describe('shader asset type')`: `it.each` over the four imports `('%s parses and validates')`; `it('inferAssetType')`; `it('isShaderImport')`; `test('a .frag NamedImport infers Import<shader>')`; `it('frag / vert / glsl → shader')` | 0 lexer / parser errors, `getErrors` empty, no `UNKNOWN_EXTENSION`; `inferAssetType` `'shader'` for `.frag`, `.vert`, `.glsl`, `.FRAG`, `undefined` for `.fragment`; `isShaderImport` true for `.frag` and `as shader`, false for `.frag as css`; Typir name `Import<shader>`; inferrer `'shader'`, `.xyz` still `'html'`. |
| FR-002 / SC-002 | `language/src/__tests__/keyword-identifiers.spec.ts` | `describe('shader as a name')`: `it.each` over six sources (action + call, parameter, `const`, `for`, object key, `$operationdata.shader`); `test('import shader from "./a.html" validates and compiles')` (C-15) | `getErrors` empty and `Effect.runPromise(compile(src))` resolves; the import case on a `mkdtempSync` dir with `a.html` and `styles.css`, `compile(source, { sourceUri })`, `JSON.stringify(config.actions)` contains the HTML. Gate: `pnpm run check:examples` exits 0. |
| FR-003 / SC-003 | `language/src/__tests__/textmate-grammar.spec.ts`; `language/src/__tests__/completion.spec.ts`; `language/src/lsp/__tests__/formatter.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts` | existing keyword test + `it('shader after as is an asset type')`; `it('as | offers shader')`; `it('as   shader: one space, idempotent')`; existing "names every grammar keyword" | scope `support.constant.asset-type.eligian` for `shader` in `import a from "./a.txt" as shader`; exactly one item `shader` of kind Keyword, and `html`, `css`, `media`; formatted `toBe('import a from "./a.txt" as shader')` twice. |
| FR-005 / SC-004 | `shader-imports.spec.ts` | `describe('shaderTemplateName')`: `it.each` over the six SC rows; `it('a path leaving the directory validates')` | `toBe` per row (runs on Linux in CI and Windows locally); `../shared/noise.glsl` program: 0 errors. |
| FR-006, FR-008, FR-010, FR-029 / SC-005 | `language/src/compiler/__tests__/shader-templates.spec.ts` (NEW) + fixture `compiler/__tests__/__fixtures__/shaders/{main.eligian, globe.frag, shaders/sky.vert, shaders/unused.glsl}` | `describe('shader templates in the compile result')`: `it('placeholders in rendererOptions')`, `it('templates equal the files')`, `it('one leading BOM is stripped')`, `it('two BOMs keep one; an inner BOM stays')`, `it('the configuration holds no shader text')`, `it('no source path: placeholders, no templates')`, `it('no shader import: no templates key')` (`compileWithMap`, `compileProgramWithMap`; the `compileFile` half is in `cli/src/__tests__/shader-sidecar.spec.ts`, `it('compileFile: no templates key without a shader')`), `it('two paths, one name: one entry')`, `it('two names, one path: one entry')`, `it.each(['layout', 'provider'])('a shader named %s beside a %s import keeps its own text')` (C-6: `import layout from "./globe.frag"` before `layout "./layout.html"`; `import provider from "./globe.frag"` before `provider "./v.mp4"`); in `asset-loading/__tests__/compiler-integration.spec.ts`: `it('a shader import records its text under its path')`, `it('no shader import: no shaderTexts key')` | the two named-like-a-key cases: `templates['shader/globe.frag']` `toBe` the `.frag` file's text (not the HTML, not `./v.mp4`); `loadProgramAssets` on the fixture: `shaderTexts` `toEqual({ './globe.frag': text })`, and `'shaderTexts' in result === false` without a shader; `addControllerToElement` `operationData.rendererOptions` `toEqual` the SC object; `templates` `toEqual` the `fs.readFileSync(…, 'utf8')` texts (CRLF kept: the test also writes a CRLF copy of `globe.frag` into a temp dir, so the case does not depend on the checkout's line endings); BOM files written by the test (`'\uFEFF' + text`, `'\uFEFF\uFEFF' + text`, `'a\uFEFFb'`); `JSON.stringify(config)` does not contain the first lines; `'templates' in result === false`. The `compileFile` half and the sidecar / bundle / MCP halves of the BOM case are in SC-017, SC-012, SC-018: each writes the shader file of its temp copy as `'\uFEFF' + text` and expects `text` (`it('the BOM is stripped in the sidecar')`, `it('a BOM shader reaches the bundle entry without the BOM')`, `it('full: a BOM shader\'s template has no BOM')`). |
| FR-007 / SC-006 | `shader-imports.spec.ts` | `describe('placement')`: `it.each` over the seven allowed positions `('allowed in %s')`; `it.each` over the fourteen SC rejects `('%s: shader-outside-renderer-options on the reference')` | allowed: 0 diagnostics with that code; rejects: exactly 1 with that code, `range` equals the `@f` reference's CST range (found by `AstUtils.streamAst(…).filter(isVariableReference)`); other codes not asserted. |
| FR-009 / SC-007 | `shader-imports.spec.ts` | `describe('shader file as HTML')`: four `it`s | counts by code as SC-007 (`shader-file-as-html` 1 / 1 / 0 / 0; `asset-type-conflict` 0 for `as html`, 1 for `as css`). |
| FR-018 / SC-008 | `language/src/__tests__/shader-imports-assets.spec.ts` (NEW, real file URIs) + fixture `__tests__/__fixtures__/shader-assets/{main.eligian, globe.frag}`; `errors/__tests__/type-guards.spec.ts`; `errors/__tests__/exhaustive-matching.spec.ts` (C-14); `asset-loading/__tests__/asset-validation-service.spec.ts` (the `validateAsset` case) and `asset-loading/__tests__/compiler-integration.spec.ts` (the `buildLoadError` case: an `IAssetLoader` whose `loadFile` throws gives one `ShaderImportError` "Failed to load asset: …", which covers the branch without a real unreadable file); `__tests__/asset-import-validator-codes.spec.ts` (C-14); `cli/src/__tests__/shader-sidecar.spec.ts` + fixture `cli/src/__tests__/__fixtures__/shaders-missing/{missing-shader.eligian}`; `cli/src/__tests__/mcp-check.spec.ts` | `it('missing: one shader-import-error on the path')`, `it('present: none')`; `it('isShaderImportError / isAssetError')`; `it('formats with the path')`; `it('validateAsset shader missing → ShaderImportError')`; `describe('a missing shader through the real entry')`: `it('check')`, `it('compile')`, `it('compile --bundle')`, `it('smoke')`; `it('eligian_check reports shader-import-error with an overlay')` | language: exactly 1 error, code `shader-import-error`, range = the `path` string, message contains `Asset file not found: ./missing.frag`; guards true / true / `isMediaImportError` false; formatted message ends `(./missing.frag)`; one error `_tag: 'ShaderImportError'`. Real entry on a temp copy: `check` status ≠ 0, stdout contains `shader-import-error`; `compile` status 1, output contains `Asset file not found: ./missing.frag`; `--bundle` status ≠ 0 and the same text; `smoke` status ≠ 0, output matches `/shader-import-error|Asset file not found: \.\/missing\.frag/`. MCP: diagnostic code, severity `error`, `overlay` present. |
| FR-019 / SC-009 | `language/src/lsp/__tests__/shader-definition.spec.ts` (NEW) + the `shader-assets` fixture | `it('path → the file at 0:0')`, `it('missing file: no shader link')`, `it('@f → the NamedImport')`, `it('an HTML import path is unchanged')` | one `LocationLink`, `targetUri === URI.file(globe.frag).toString()`, `targetRange.start` `{0,0}`, `originSelectionRange` = the path string; `undefined` or no link to `missing.frag`; link range inside the `NamedImport` CST; on the HTML path, no link whose `targetUri` is the HTML file (the result is what `DefaultDefinitionProvider` gives for a string today). |
| FR-020, FR-021 / SC-010 | `language/src/__tests__/hover-import-and-label.spec.ts` (+ a 12-line `globe.frag` in a fixture dir; real-file part through `services.lsp.HoverProvider.getHoverContent`) | `describe('shader hover')`: `it('import: heading, template, first 10 lines, …')`, `it('@f in rendererOptions: the same')`, `it('missing: File not found')`; `describe('buildImportHover fallback rows')`: `it.each` over `.mp4`, `.html`, `.htm`, `.ogg`, `.json`, `.xyz` | text contains `Import<shader>`, `./globe.frag`, `shader/globe.frag`, a line ```` ```glsl ````, lines 1 and 10, not line 11, and `…`; missing: `File not found`, no fence; fallback rows `Import<media>`, `Import<html>`, `Import<html>`, `Import<media>`, `Import<json>`, `Import<unknown>`. |
| FR-017 / SC-011 | `language/src/compiler/__tests__/eligius-lint.spec.ts`; `cli/src/__tests__/shader-sidecar.spec.ts` (real entry) + fixture `cli/src/__tests__/__fixtures__/shaders-lint/{main.eligian, globe.frag, host.ts, layout.html, styles.css}` | `describe('templates (spec 060 phase 4)')`: `it('a misspelt literal is E001 at the addController line')`, `it('@f alone: no E001')`, `it('no shader import: a template: literal is E001')`, `it('LINT_RULES_CHECKED_BY_ELIGIAN unchanged')`; `it('eligian check prints one eligius-E001')` | exactly 1 finding `rule === 'E001'`, message contains `shader/glob.frag` and `shader/globe.frag`, `location.line` = the call's line; 0 `E001`; 1 `E001`; `toEqual(['W111', 'E320'])`; real entry: status ≠ 0, stdout has exactly one `eligius-E001`. |
| FR-011 / SC-012 | `cli/src/__tests__/bundler/runtime-bundler.spec.ts`; `cli/src/__tests__/bundler/bundle-runs.spec.ts` + fixture `cli/src/__tests__/__fixtures__/shaders-smoke/` (C-10) | `describe('templates (spec 060 phase 4)')`: `it('a sorted templates map after the renderers')`, `it.each([undefined, {}])('no templates: no key (%s)')`, existing `it.each` "entry equals the golden"; `describe('a shader reaches the renderer in the bundle')`: `it('setup sees the shader text')`, `it('a BOM shader reaches the bundle entry without the BOM')` | extract the lines from the one whose trim is `templates: {` to the next whose trim is `},`, strip `templates: ` and the last comma, `JSON.parse` `toEqual` the map, `Object.keys` order `['shader/a.vert', 'shader/b.frag']`, its index after the last `renderers` line; no line trimmed-starting `templates:`; goldens `toBe` (no edit). Bundle: `createBundle` on a temp copy, the jsdom window of `bundle-runs.spec.ts:114-160` (page without scripts, `stubMissingBrowserApis`, `installCanvasContexts`), `await ready`, `window.__dotsFrag === readFileSync(dots.frag)`, virtual-console errors `[]`. BOM: the temp copy's `dots.frag` is rewritten as `'\uFEFF' + text` before `createBundle`; in the jsdom window `window.__dotsFrag === text` and `window.__dotsFrag.charCodeAt(0) !== 0xfeff`. A bundler path that re-reads the file or skips `stripBom` (FR-029) fails it. |
| FR-013, FR-026 / SC-013 | `cli/src/__tests__/smoke-shaders.spec.ts` (NEW) + fixture `shaders-smoke/{main.eligian, host.ts, dots.frag, layout.html, styles.css}` | `describe('a shader reaches the renderer through smoke (spec 060 phase 4)')`: `it('setup, setParameter and a pinned label')`, `it('also with determinism')`, `it('without templates: unable to resolve the placeholder')`, `it('the real entry: smoke --determinism exits 0')` | `smokeConfig(config, map, { host, templates, sourceDir, scenario: { steps: [{ wait: 200 }, { snapshot: 'placed' }] }, listener: { step } })`: `problems` `[]`; `snapshot['shader-line'].text` = first line of `dots.frag`; `Number(snapshot['spin-calls'].text) >= 1`; `snapshot.pin.style` contains `translate(`. Determinism: `problems` `[]`. No templates: exactly 1 problem, message contains `Unable to resolve placeholder 'template:shader/dots.frag'`. Real entry: status 0. |
| FR-012 / SC-014; SC-023 (dev part) | `cli/src/__tests__/dev-server.spec.ts` | `describe('eligian dev serves the shader templates (spec 060 phase 4)')`: `it('the dev bundle hands the renderer the shader')`, `it('rewriting the shader reloads with the new text')`, `it('runs examples/canvas-globe')` | the phase 3 harness (`:1223-1293`), factored into a local `runServedBundle(server)` helper used by the three cases: `window.__dotsFrag` equals the text, errors `[]`; after `fs.writeFileSync(dots.frag, NEW)`, wait for the next `event: reload` on `EVENTS_PATH` (the file's SSE reader), then a fresh window from the newly served `bundle.js` gives `NEW`; the example: `ready` resolves, one `#stage > canvas.eligius-canvas`, errors `[]`. |
| FR-014 / SC-015 (a), (b); FR-014 first bullet (CompilationService) | `extension/media/__tests__/preview-messages.spec.ts`; `extension/src/extension/preview/__tests__/preview-panel-lifecycle.spec.ts`; `extension/src/extension/preview/__tests__/compilation-service.spec.ts` | `test.each(['trusted host', 'stub host', 'no host'])('templates reach EligiusResourceImporter (%s)')`; CompilationService: `test('carries the templates of compileWithMap')`, `test('no templates: no templates key')`; `describe('shader templates (spec 060 phase 4)')`: `it('initialize carries templates')`, `it('the shader file is watched')`, `it('saving it recompiles')`, `it('a compile without templates unwatches')`, `it('dispose clears the watch')`, `it('a ../ name resolves against the document dir')` | (a) last `h.registrations` entry (`preview-messages.spec.ts:33-34`, `:81-84`) has `templates` `toEqual({ 'shader/a.frag': 'x' })`. (b) the `FileWatcher` mock (`:183-189`) becomes a recording one (`h.watches: Map<string, () => void>`, `watch` sets, `unwatch` deletes, `dispose` clears); the posted `initialize` payload `templates` `toEqual` the map; an entry for `path.resolve(dirname(doc), 'a.frag')`; calling it adds exactly one `compile` call; after a templateless compile no entry and `unwatch` recorded; after `dispose()` no shader entry; `shader/../shared/noise.glsl` watched at `path.resolve(dirname(doc), '../shared/noise.glsl')`. CompilationService (FR-014's first bullet; a plan addition, SC-015 names only (a) and (b)) covers the one edit (b) cannot see, because (b) replaces `CompilationService` with a `vi.mock` (`preview-panel-lifecycle.spec.ts:173-181`): the file's `@eligian/language` mock (`compilation-service.spec.ts:24-30`, today `Effect.map(config => ({ config, map: … }))`) spreads a new hoisted `h.extra` into that result (default `{}`, reset in `beforeEach`); with `h.extra = { templates: { 'shader/a.frag': 'x' } }`, `(await new CompilationService().compile(documentUri)).templates` `toEqual({ 'shader/a.frag': 'x' })`; with the default, `'templates' in result === false`. Existing cases unchanged. |
| SC-016 (c) | manual, `compliance.md` | | `pending user` with SC-016 (c)'s steps on `examples/canvas-globe/main.eligian` (R-6). |
| FR-015 / SC-017 | `cli/src/__tests__/shader-sidecar.spec.ts` (NEW, spawned real entry) on a temp copy of `shaders-smoke` | `describe('the templates sidecar of a plain compile')`: `it('-o out/story.json writes story.templates.json')`, `it('--minify: compact')`, `it('-o -: stdout is the config, nothing written')`, `it('--check writes nothing')`, `it('no shader: no sidecar, no note')`, `it('the BOM is stripped in the sidecar')`, `it('--quiet: sidecar written, nothing about templates on stderr')`, `it('-o - --quiet: no not-written note')`; `describe('templatesPath')`: `it.each` over three rows | status 0; `JSON.parse(sidecar)` `toEqual({ 'shader/dots.frag': text })`; stderr contains `story.templates.json` and `templates`; stdout does not contain the shader text; minified: no `\n` outside the string values (`JSON.stringify(JSON.parse(s)) === s`); `-o -`: `JSON.parse(stdout)` is the config, stderr contains `not written`, no `*.templates.json` under the temp dir; `--check`: directory listing unchanged; plain: no `plain.templates.json`, stderr lacks `templates`; BOM: the temp copy's `dots.frag` is `'\uFEFF' + text`, the sidecar's value is `text`; `--quiet`: `-o out/story.json --quiet` exits 0, `story.templates.json` exists and parses to the map, stderr does not contain `templates`; `-o - --quiet`: exit 0, `JSON.parse(stdout)` is the config, stderr does not contain `not written`, no `*.templates.json` under the temp dir; `templatesPath` rows `toBe`. |
| FR-016 / SC-018 | `cli/src/__tests__/mcp-compile.spec.ts`; `cli/src/__tests__/mcp-stdout.spec.ts` | `describe('templates (spec 060 phase 4)')`: `it('full returns the map')`, `it('summary lists the names')`, `it('fragment returns neither')`, `it('no shader: no key in any view')`, `it('full: a BOM shader\'s template has no BOM')`, `it('DESCRIPTION names templates')`; spawned: `test.skipIf(!built)('eligian_compile full returns templates in frames only')` | through `startInMemoryServer` and the file's fixture / gate setup: `templates` `toEqual({ 'shader/dots.frag': text })` and `Schema.decodeUnknownSync(Success)` passes; `summary.templates` `toEqual(['shader/dots.frag'])`, no top-level `templates`; no key at either level; BOM: on a temp copy of the fixture whose `dots.frag` is `'\uFEFF' + text`, `full`'s `templates['shader/dots.frag']` `toBe(text)` (does not start with U+FEFF); `DESCRIPTION` contains `templates`; spawned: result has `templates`, `expectOnlyFrames(recorded.stdout())` passes, and the shader text occurs in stdout only inside frames (it is JSON-escaped in the frame). The run must show as executed (C-11). |
| FR-017 / SC-019 | `extension/src/language/__tests__/eligius-lint.spec.ts` | `describe('template names (spec 060 phase 4)')`: `it('a misspelt template literal is E001')`, `it('@f alone: no E001')` | real temp dir (`globe.frag`, `host.ts` exporting `renderers = { Globe }`, the program); first `document.diagnostics` has 0 errors; then `lintDocument` params hold exactly 1 / 0 findings with rule `E001`. |
| FR-023, FR-024 / SC-020 | `language/src/__tests__/diagnostic-code-registry.spec.ts`; `cli/src/__tests__/mcp-knowledge.spec.ts`; `cli/src/__tests__/agents.spec.ts`; `cli/src/__tests__/mcp-instructions.spec.ts` | existing tests | `NEW_CODES` (`:41`) gains the three codes; "no code lacks an overlay" and the overlay caps pass after `pnpm -C packages/cli build`; the AGENTS.md block tests (`agents.spec.ts:534-537`, `mcp-instructions.spec.ts:319-324`) pass unchanged. |
| FR-006, FR-008, FR-022 / SC-021 | `shader-imports.spec.ts`; `language/src/lsp/__tests__/document-symbols.spec.ts` | `describe('references and names')`: `it('@f links to the NamedImport')`, `it('@g without an import: unresolved reference')`, `it('const f beside import f: collision error')`, `it('two imports named f: DUPLICATE_IMPORT_NAME')`, `it('two names for one path: no diagnostic')`; `it('shader import symbols')` | `ref.variable.ref` is the `NamedImport` `f`; the existing linking error; the existing collision error; exactly 1 error on the second `name` with the `DUPLICATE_IMPORT_NAME` message; 0 diagnostics; symbol details `import "./a.txt" as shader` and `import "./globe.frag"`. |
| FR-028 / SC-024 | `language/src/__tests__/completion.spec.ts`; `language/src/__tests__/shader-predicate-shared.spec.ts` (NEW, its own file because `vi.mock` is file-wide); `shader-imports.spec.ts` | `describe('@ completion of shader imports (spec 060 phase 4)')`: `it.each` over the two allowed cursors `('offers f in %s')`, `it.each` over the four rejected cursors `('no f, still h, in %s')`; `describe('validator and completion call the one exported predicate')`: `it('the completion request calls it')`, `it('the validation of the same document calls it')`; in `shader-imports.spec.ts`: `it('the predicate matches the validator on every SC-006 case')` | labels contain / do not contain `f`, always contain `h`. Shared predicate (the SC-024 mechanism): `vi.mock('../utils/shader-imports.js', async importOriginal => { const actual = await importOriginal<typeof import('../utils/shader-imports.js')>(); return { ...actual, isInRendererOptions: vi.fn(actual.isInRendererOptions) }; })`; services from `createEligianServices(EmptyFileSystem)` after the mock; one document with `import f from "./a.frag"` and a cursor after `@` inside `rendererOptions`. `vi.mocked(isInRendererOptions).mockClear()`, then the completion request (`expectCompletion`) → the mock was called at least once with a node whose `$type` is `'VariableReference'` (the real node or Langium's synthetic one, C-9), and the completion still offers `f`; `mockClear()` again, then `DocumentBuilder.build([document], { validation: true })` on the same text with `@f` → the mock was called with that `VariableReference` node. A completion override or validator with its own copy of the walk leaves the mock uncalled in its half and fails. The third case runs `isInRendererOptions` on the `@f` reference of every SC-006 case and compares it with that case's diagnostic count (`true` ⇔ 0 `shader-outside-renderer-options`, `false` ⇔ 1). |
| FR-025 / SC-022 | compliance grep | | `grep -n shader CHANGELOG.md` has a line between `## Unreleased` and the next `## ` that names `.templates.json`. |
| FR-027 / SC-023 | `cli/src/__tests__/canvas-globe-example.spec.ts` (NEW); `cli/src/__tests__/mcp-project.spec.ts`; `dev-server.spec.ts` (above); gates | `it('has the success-criterion content')`, `it('compiles rendererOptions to the template')`; `it('lists the shader as an existing asset')` | file content: 1 `import globeFrag from`, 2 `addController("PinnedLabelController"` (one with `[`, one with `"ISS"`), ≥ 1 `animateParameter`, the `CanvasController` inside `init [`; `compileFile` → `rendererOptions.fragmentShader === 'template:shader/globe.frag'`; `eligian_project` file `globe.frag` `kind: 'asset'`, `exists: true`. Gates below. |

## Build integration

- **package.json / exports / files**: no change in any package. The new language modules are reached through existing entry points (`compileWithMap`, validators, LSP services); nothing new is exported from `@eligian/language` (the CLI and the extension use `templates` through the existing result types). `@eligian/language/eligius-lint` keeps its path; `lintCompiledConfig` gains an optional parameter.
- **`packages/cli/esbuild.mjs`**: unchanged. All new code is workspace source inlined into `dist/cli.mjs`; no new external, so `package-bin.spec.ts` keeps passing. `node:path` / `node:fs/promises` are Node built-ins, already used by the bundle.
- **MCP start path**: `utils/shader-imports.ts`, `validators/shader-validator.ts`, `hover/shader-head.ts` are declaration-only modules (no top-level work, no `console.*` / `process.std*`).
- **Grammar**: `pnpm langium:generate` first (AGENTS.md checklist item 4), in the grammar group; `pnpm run check:examples` right after it (roadmap §6).
- **CHANGELOG**: one `Unreleased` → `### Added` bullet (FR-025). README, LANGUAGE_SPEC, the tour and `eligian_docs` chunks: phase 5 (spec non-goals).
- **AGENTS.md checklist item 6**: no brief tree change (R-7, `TREE_VERSION` stays 2, `mcp/brief/tree.ts:9`).
- **Example formatting**: `node packages/cli/bin/cli.js fmt --write examples/canvas-globe/main.eligian` before the example gates.
- **Gates**: per task group `pnpm typecheck`, scoped vitest (`pnpm -C packages/<pkg> exec vitest run <files>`), `pnpm check`; `pnpm effect:check:language` after the compile-result group and `pnpm effect:check:cli` after the bundle and MCP groups (Effect code touched); `pnpm -C packages/cli build` before every knowledge, real-entry or spawned test (C-11). Last group: `pnpm build`, `pnpm typecheck:tests`, `pnpm check`, `pnpm test`, `pnpm run ci`, `pnpm run check:examples`, `pnpm run fmt:examples`, `pnpm run smoke:examples`, `node packages/cli/bin/cli.js smoke examples/canvas-globe/main.eligian --determinism`, `pnpm effect:check`, `pnpm test:coverage:ci` (language thresholds unchanged).

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| **Keyword growth**: `shader` used as a name (roadmap §6). | `'shader'` in `Identifier` and `ActionName` (FR-002); SC-002's seven forms; no `.eligian` file uses it today (spec Edge cases); `check:examples` after the grammar group. |
| **A shader reaching the DOM** (templates are not sanitised; Eligius resolves `template:` anywhere, D-9). | One shared predicate for the validator and completion (FR-028); the validator is an error, and every compile route stops on validation errors (C-17); `layout` / `as html` on a shader file is an error (FR-009). Hand-written `"template:…"` literals stay the author's choice (R-9) and the lint checks their names (FR-017). |
| **Typir sees a shader as HTML** (C-2). | A-2: Typir's table and union gain `'shader'`; SC-001's Typir cases. |
| **Concurrency on the shared Langium services** (MCP tools, editor + CLI in one process). | `shaderTemplateName` is pure; the scope provider, validators and completion read the AST only; the templates map is built per compile inside `transformAST` from that compile's assets and carried in its result (no module state, the B3 rule at `ast-transformer.ts:99-104`); the hover and the definition read the file per request, uncached. |
| **jsdom globals and layout** (smoke, bundle, dev tests). | The fixture host writes through `context.canvas.ownerDocument` / `.defaultView` (C-10); every canvas window gets `stubMissingBrowserApis` + `installCanvasContexts`; bundle / dev windows come from the served page without scripts (phase 3 A-8); the projection stays at `(0, 0)` and the renderer has `parameterNames` and `setParameter` (phase 3 C-1, C-13). |
| **stdout pollution**: `-o -` and `eligian mcp`. | The sidecar notes use `console.error` (C-13); `-o -` writes no sidecar (R-3); SC-017 parses stdout as JSON; SC-018's spawned server runs `expectOnlyFrames`. No `console.*` is added to the language package. |
| **Spawned tests silently skipped** (C-11). | `pnpm -C packages/cli build` before the groups that need it; compliance quotes the run lines. |
| **Startup time** (`eligian mcp`, CLI). | Three small modules in the existing bundles; no new external; shader files read once per compile with the other assets. |
| **Windows paths.** | Template names from the import string with `\` → `/` and `posix.normalize` (SC-004 on both platforms); the preview maps names back with `path.resolve`; the sidecar path is a string transform; definition `targetUri` through `URI.file`; tests compare URIs built the same way and normalise `\r\n` where they read text. CRLF fixture content is written by the test (SC-005), not taken from the checkout. |
| **Large shaders in one webview message / one bundle entry.** | No limit added (spec Edge cases); GLSL is small next to the inlined CSS and media the bundler already handles. |
| **Coverage thresholds (language).** | Every branch of the new code has a case: template name rows, BOM 0 / 1 / 2 / inner, predicate allowed / rejected positions (incl. synthetic completion node), constant map with and without a source path, both `shader-file-as-html` triggers and the non-triggers, the three `case 'shader'` sites (missing via `validateAsset`, load failure via a stubbed `IAssetLoader.loadFile` throwing in `loadProgramAssets`), `shaderTexts` created / absent and a shader import named like a default-import key (C-6), definition hit / missing / other import, hover hit / missing / more-than-10, completion allowed / filtered. `test:coverage:ci` in the last group. |
| **Existing test harnesses** (C-14, the preview's `FileWatcher` mock). | Harness additions only (a `never`-switch case, an `ERRORS` row, a recording watcher); no existing expectation is edited. |

## Suggested task groups (for tasks.md)

1. **Spec amendments** A-1, A-2 into spec.md (Review notes). Gate before everything else.
2. **Grammar and editor**: `eligian.langium`, `pnpm langium:generate`, TextMate; SC-002, SC-003; `check:examples`.
3. **Asset type and codes** [after 2]: `asset-type-inference.ts`, the unions (module 3), Typir (A-2), `isShaderImport` / `getShaderImports`; the three codes in `SOURCES` + `NEW_CODES` (FR-023, module 6) and their three overlays (FR-024, module 19), so `ASSET_ERROR_CODES` (group 5) typechecks and "no code lacks an overlay" stays green at every later CLI build; SC-001, SC-020 (registry half).
4. **Shader module and placement** [after 3]: `utils/shader-imports.ts`, scope provider, constant folder, `ShaderValidator` + forwarders + registration, `import-validation.ts` early return; SC-004, SC-006, SC-007, SC-021.
5. **Missing file** [P with 4, after 3]: `ShaderImportError` and its switch sites, `ASSET_ERROR_CODES`, C-14 harness rows; SC-008 (language half). Does not edit `codes.ts` (group 3 did).
6. **Compile result and lint** [after 4, 5]: `AssetLoadingResult.shaderTexts` (C-6), IR, `transformAST`, pipeline results, `compileFile`, `lintCompiledConfig` + both callers; SC-005 (incl. the named-like-a-key cases and the `compiler-integration.spec.ts` cases), SC-011 (language half), SC-019; `effect:check:language`.
7. **IDE** [P with 6, after 4]: completion filter, Go to Definition, hover (+ `shader-head.ts`), `buildImportHover` fallback; SC-009, SC-010, SC-024 (incl. `shader-predicate-shared.spec.ts`).
8. **CLI runtimes** [after 6]: bundle (`generateEntryPoint`, `RuntimeBundleConfig`, `createBundle`), smoke (`SmokeOptions`, `smokeFile`), the `shaders-smoke` / `shaders-missing` / `shaders-lint` fixtures; SC-012 (incl. the BOM case), SC-013, SC-014 (first two cases); `effect:check:cli`.
9. **CLI compile and MCP** [after 6]: `templatesPath`, `compileFileCLI`, `check/lint.ts`, `eligian_compile`; `pnpm -C packages/cli build`; SC-017 (incl. BOM and `--quiet`), SC-018 (incl. BOM), SC-008 (real-entry and MCP half), SC-011 (real-entry half); `effect:check:cli`.
10. **Preview** [P with 8, 9, after 6]: `CompilationService`, `EligiusEngineService`, `PreviewPanel`, `media/preview.ts`, harness edits; SC-015 and the `compilation-service.spec.ts` cases (FR-014's first bullet).
11. **CHANGELOG, example** [after 4, 8, 9]: CHANGELOG bullet, `examples/canvas-globe/` (formatted), `canvas-globe-example.spec.ts`, `mcp-project.spec.ts` case, the dev example case (needs group 8's `templates:` entry lines; without them `createEngine` throws "Unable to resolve placeholder", spec R-8), the example's smoke / determinism gates (need group 8's `SmokeOptions.templates`); `pnpm -C packages/cli build`; SC-020 (knowledge half, after the build), SC-022, SC-023 (content), SC-014 (example case).
12. **Final gates**: SC-023's full list, `compliance.md` (SC-016 (c) `pending user` with its steps).

## Open questions

None blocking. One note for the user: the AGENTS.md "DSL features" list gains no shader line in this phase; the plan leaves it with LANGUAGE_SPEC and the docs chunks in phase 5 (spec non-goals), the way phase 3 left `renderer`.

## Review notes

- Plan written 2026-12-21 from the reviewed spec (Q1–Q7 clarified). C-1 (generated files are gitignored) and C-2 (Typir's own extension table) need amendments A-1 and A-2 before tasks.md; C-3 to C-17 are plan readings that change no FR / SC text.
- Plan review 1 (2026-12-21), all seven issues applied, none rejected. (1) BOM coverage: SC-012 gains `it('a BOM shader reaches the bundle entry without the BOM')` and SC-018 `it('full: a BOM shader\'s template has no BOM')`, beside SC-017's sidecar case; the SC-005 row names all three. (2) `CompilationService`: `compilation-service.spec.ts` gains two cases through its own `@eligian/language` mock (`:24-30`), since `preview-panel-lifecycle.spec.ts` mocks the service away (`:173-181`); in the SC-015 row and group 10. (3) SC-024: the shared predicate is proven with `vi.mock('../utils/shader-imports.js')` wrapping `isInRendererOptions` in `vi.fn(actual)` in a new `shader-predicate-shared.spec.ts`, asserted called from the completion request and from validation; module 10's contradictory "spies on the module export" is replaced. (4) Task groups: the three codes and their overlays move to group 3 (`ASSET_ERROR_CODES` is `Record<AssetError['_tag'], DiagnosticCode>`, `asset-import-validator.ts:23`; `DiagnosticCode = keyof typeof SOURCES`, `codes.ts:193`); group 11 is `[after 4, 8, 9]`. Also corrected: `diagnosticCode` is at `codes.ts:217`, not `:193`. (5) Hover fence widening dropped (FR-020 asks for a ```` ```glsl ```` fence only), and the coverage risk row no longer claims a case for it. (6) SC-017 gains `--quiet` cases for the sidecar and for `-o -`. (7) C-6 rewritten: shader texts are no longer looked up in the name-keyed `importMap`, where a default import (`importMap.layout`, `.styles`, `.locales`, `.provider`, `compiler-integration.ts:204-241`) overwrites a shader named `layout` / `styles` / `locales` / `provider`; `loadProgramAssets` also records them in an optional `AssetLoadingResult.shaderTexts` keyed by import path, and `buildShaderTemplates(program, shaderTexts)` reads that (module 4 and module 8 updated; SC-005 gains `it.each(['layout', 'provider'])` and two `compiler-integration.spec.ts` cases).
- Verified for this plan: `ts_module_exports` on `utils/asset-type-inference.ts`, `compiler/pipeline.ts`, `compiler/eligius-lint.ts`, `asset-loading/compiler-integration.ts`, `utils/path-utils.ts`; `ts_references` on `lintCompiledConfig` and `lintCompiled`; Grep / Read for every other `file:line` above, the installed `eligius` 4.4.1 (`lm.d.mts:2111-2215`, `ef.mjs:8472-8510`, `lint.mjs:4280-4295`, `lint.d.mts:6443-6447`, README "Shaders as templates") and Langium 4.4.2 (`completion-provider.js:305-358`, `file-system-provider.d.ts`).

# AGENTS.md — VS Code extension

Local context for the extension package. Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply.

VS Code extension: LSP client + webview preview, plus on-the-fly compile, CSS/HTML/label hot-reload, and locale editing.

## Layout (`src/`)
- `language/` — LSP language server entry (`main.ts`), `import-processor.ts`, `test-helpers.ts`, `__tests__/`. Wraps `@eligian/language` services.
- `extension/` — extension host + UI:
  - `main.ts` — activation entry point. `commands/` — registered commands (`compile`, `preview`, `render-video`, `locale`, `jsdoc`).
  - Watchers/hot-reload: `base-watcher-manager.ts`, `css-watcher.ts`, `css-loader.ts`, `html-watcher.ts`, `labels-watcher.ts`, `debounce-util.ts`.
  - Webview/preview: `preview/` (`PreviewManager`, `PreviewPanel`, `CompilationService`, `EligiusEngineService`, `FileWatcher`, `MediaResolver`, `templates/`), `webview-css-injector.ts`, `webview-uri-converter.ts`, `decorations/` (block-label decorations).
  - Locales/labels: `locale-editor/` (custom editor provider, file watcher, usage tracker, validation, serializer, `templates/`), `locale-link-provider.ts`, `label-entry-creator.ts`, `label-file-creator.ts`.
  - Coding agents: `mcp/` — `server-definition-provider.ts` (registers the `eligian mcp` server: the `lm` provider, or Cursor's `registerServer`; watchers; the install prompt), `install-state.ts` (pure: the `eligian` ≥ 1.1 version gate, user-server detection, package manager, install command). Specs `mcp-provider.spec.ts`, `mcp-install-state.spec.ts`.
- Tests: `extension/__tests__/`, `extension/locale-editor/__tests__/`, `language/__tests__/` (`*.spec.ts`) — there is no `src/__tests__/`.

## Gotchas
- A changed stylesheet hot-reloads into the preview without restarting the timeline — preserve that when touching watchers. Any other file of the program (`programFiles` of `@eligian/language`: layout, locales, libraries, host module and what it imports, media) recompiles, with the kept playhead.
- The server and the extension bundle `@eligian/language` and `@eligian/shared-utils` from their sources (`WORKSPACE_SOURCES` in `esbuild.mjs`), never from their `dist`: that has a Langium of its own, and two of them turn cancelled requests into error messages (checked by `build-output.spec.ts`).
- Bundled with esbuild. Build/test via root `pnpm` scripts; do not introduce a separate bundler.

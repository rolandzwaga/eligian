# AGENTS.md — shared-utils

Local context for the shared-utils package. Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply.

Small cross-package utilities. Keep it dependency-light — it's imported by `language`, `cli`, and `extension`, so avoid pulling in heavy or platform-specific deps.

## Layout (`src/`)
- `errors.ts` — shared tagged-error definitions (`_tag` discriminants; Effect-compatible).
- `file-loader.ts` — file reading helpers.
- `path-resolver.ts` — path resolution (mind the Windows path rule in root AGENTS.md).
- `address.ts` — the address of a file as a URL: local or not, its file name and suffix. Use it for every address in CSS, HTML or a config.
- `file-types.ts` — the one table of extension → MIME type and kind.
- `message-relay.ts` — passes the messages of presentations on (`eligian dev`, the previews, `eligian smoke`); imported as `@eligian/shared-utils/message-relay`, also by the webview.
- `tag-guard.ts` — tagged-union type guards.
- `locale-guards.ts` — `isLocaleReference` etc., inlined from eligius (see gotcha below).
- `index.ts` — package exports.

## Gotchas
- Changes here ripple to all consumers — run a full `pnpm build` + `pnpm test`, not just this package.
- Error types feed the Effect pipeline; keep them tagged or the Effect LSP flags them as untagged global `Error`.
- **Never import a runtime value from `eligius` here or in any Node-side consumer** (compiler, LSP server, extension host, tests). eligius ≥ 2.2.2 bundles jquery@4, which throws `jQuery requires a window with a document` on load in DOM-less Node. Type-only imports are fine (erased at build). That is why `locale-guards.ts` exists.

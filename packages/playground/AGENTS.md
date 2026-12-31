# AGENTS.md: playground

Local context for the playground on the website (spec 068). Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply. Private: not on npm, the website is its only user.

- `esbuild.mjs`: `dist/worker.js`, the language server of `packages/extension` (`src/language/main.ts`, **as it is**) and the compiler in one web worker. Both keep their `node:fs` and the like; the build puts the stand-ins of `src/node/` in their place.
- **The build fails when the server uses something of Node that has no stand-in.** Import a module of Node with `import * as fs` or by name, not as a default: then esbuild sees a missing function. If the browser can do it, add it to `src/node/` with a test in `node.spec.ts` that compares it with Node; if not, the use has to go.
- `src/node/files.ts`: the files in memory. The page changes them (`files` in `src/protocol.ts`) before it tells the server about a change.
- `src/playground-port.ts`: what the page asks beside the language server protocol: `files` and `compile`. It must be imported before the server.
- `worker.spec.ts`: in a real browser, every program of `examples/` compiles to the configuration of the CLI. Needs `pnpm -C packages/playground run build` first. It also has the limit for the size of the download.

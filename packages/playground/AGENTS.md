# AGENTS.md: playground

Local context for the playground on the website (spec 068). Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply. Private: not on npm, the website is its only user: `website/build.mjs` puts `dist` under `/play/`, in a page made of `website/play.html` and `play.css`.

- `esbuild.mjs`: `dist/worker.js`, the language server of `packages/extension` (`src/language/main.ts`, **as it is**) and the compiler in one web worker. Both keep their `node:fs` and the like; the build puts the stand-ins of `src/node/` in their place.
- **The build fails when the server uses something of Node that has no stand-in.** Import a module of Node with `import * as fs` or by name, not as a default: then esbuild sees a missing function. If the browser can do it, add it to `src/node/` with a test in `node.spec.ts` that compares it with Node; if not, the use has to go.
- `src/node/files.ts`: the files in memory. The page changes them (`files` in `src/protocol.ts`) before it tells the server about a change.
- `src/page/main.ts` → `dist/page.js`: the editors (CodeMirror with its language server client), the controls and the problems. A file that changes goes to the worker first, then the server hears of it, then the program is compiled; one with errors leaves the presentation as it is.
- `src/page/frame.ts` → `dist/frame.js`: the presentation, in an iframe with a `sandbox` and **never** `allow-same-origin` in it: the program is somebody's code. The page and the frame speak `src/frame-protocol.ts`. It uses the playhead and control code of the preview (`packages/extension/media/`).
- `src/for-page.ts`: makes a compiled program ready for the frame, which has no files: text goes along as data URIs, pictures, sound and films get their address on the website.
- `src/page/project.ts`: what is open. `/play/?example=<id>` opens an example of the website, which `website/play.mjs` puts in a JSON file (with `second`, the program that plays beside it). Changes stay in `localStorage`, per example or link.
- `src/page/link.ts`: a link holds the files, compressed, after the `#`. **It is somebody else's work**: `readLink` checks everything, and the page asks before it runs. A change of what is in it needs a new `VERSION`.
- `src/page/download.ts`: the zip, with the `package.json` of the starters (`packages/language/src/starters/`).
- `src/host-module.ts`: the module under `extensions`. Sucrase takes the types out and the files are joined to one function, which the frame runs and registers with `media/host-registrations.ts` of the preview. A module can import what is in `src/packages.ts`; nothing checks its types.
- `src/page/gsap.ts`: GSAP, loaded from jsDelivr when a program uses it, with the hashes of the installed npm package (`esbuild.mjs`). The website has no copy. The tests serve it themselves.
- `src/page/presentation.ts`, `frames.ts`: a program per frame, at most two. The page passes their messages on (`relay` in `src/frame-protocol.ts`).
- `src/page/pictures.ts`: your own pictures, in IndexedDB. The worker gets their content and puts them in the configuration as data URIs; of the media of an example it has only the names. They are in a download and not in a link.
- `src/page/views.ts`, `key-row.ts`: a phone has the code or the result, and a row of characters above the keyboard. The page scrolls the code there, not the editor.
- `src/page/starter/`: the program that the playground opens with. Check it with `eligian check`, `fmt` and `smoke --determinism`.
- `src/playground-port.ts`: what the page asks beside the language server protocol: `files` and `compile`. It must be imported before the server.
- `page.spec.ts` (typing, sharing, the phone, axe-core) and `examples.spec.ts` (every example opens) and `more.spec.ts` (host modules, two programs, pictures): in a real browser, with `page-in-browser.ts`.
- `link.spec.ts`: links that are broken or made to do harm.
- `worker.spec.ts`: in a real browser, every program of `examples/` compiles to the configuration of the CLI. Needs `pnpm -C packages/playground run build` first. It also has the limit for the size of the download.

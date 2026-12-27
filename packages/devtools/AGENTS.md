# AGENTS.md: devtools

Local context for Eligius DevTools, the browser extension (spec 062, `specs/062-devtools/roadmap.md`). Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply.

WXT (Vite), Preact with signals, Manifest V3 in every browser. It imports nothing of the other packages, and only types of `eligius` outside the tests. The CLI imports `src/agent/` (`@eligian/devtools/agent`, `agent/index.ts`, `tsconfig.agent.json`) for `eligian_smoke` and `eligian_inspect`: a change there is a change of the CLI.

## Commands
- `pnpm -C packages/devtools run build`: `dist/chrome-mv3` and `dist/firefox-mv3` (also part of `pnpm build`); `dev` / `dev:firefox` start a browser with the extension and rebuild on change
- `pnpm -C packages/devtools test` · `run typecheck` (part of the root `typecheck:tests`, not of `pnpm typecheck`)

## Publishing
The workflow `.github/workflows/publish-devtools.yml` (*Publish DevTools*) sends the version of `package.json` to Chrome and Firefox; how it is set up, and why not to Edge for now: `store/SETUP.md`. `store/` has the texts and pictures of the listings: Firefox gets `amo.json` with every version, Chrome and Edge take theirs by hand (`listing.md`), and `store.spec.ts` checks the lengths, the sizes and that the descriptions are the same. `scripts/publish-edge.ts` is for Edge, unused until its job is back, because `wxt submit` does not notice a refused submission there. The icons (`public/icon/`) come from `scripts/generate-extension-icon.mjs` in the root.
- `run zip`: the packages; `run zip:sources`: what Mozilla's reviewers build it from (what is committed). Keep the build the same from those files alone: the workflow builds from them and compares
- `README.md` and `PRIVACY.md` are also the page https://eligian.dev/devtools/ (`website/devtools.mjs`): no relative links

## Layout (`src/`)
- `protocol.ts`: the messages, and the checks on what the page answers
- `agent/`: runs in the page (`entrypoints/agent.content.ts`, world `MAIN`, `document_start`). `agent.ts` is the `__ELIGIUS_DEVTOOLS_HOOK__` that Eligius registers its engines with; `recorder.ts` is the operation observer it gives them while recording; `element-history.ts` credits the changes of the page (a `MutationObserver`) to the operations; `dom-state.ts` has the comparison rules of the seek check, which `eligian smoke --determinism` uses too; `seek-check.ts` takes one path of it; `check-timeline.ts` runs outside the page: it loads the page once per path and compares, for the panel and for `eligian_inspect`
- `panel/`: the Preact views. The panel is `app.tsx` with `session.ts`, the sidebar of the Elements panel `element-view.tsx` with `element-session.ts`; each session polls the agent; `seek-check.ts` gives `agent/check-timeline.ts` the inspected page; `connection.ts` is what it needs of a page; `inspected-page.ts` is the only file with browser APIs; `source-link.tsx` makes the editor links
- `__tests__/`: the agent and the whole panel on a real engine in jsdom (`engine-fixture.ts`, whose `TestPage` stands in for the browser)

There is no background script and no messaging: the panel calls the agent with `inspectedWindow.eval` and gets JSON text back.

Source links and marks come from `eligian dev`: `GET /__eligian/sources?build=<id>` (`packages/cli/src/dev/source-index.ts`; its types are written again in `protocol.ts`). The agent fetches it, because only the page's own origin may read it. Places go by action id and operation index.

The sidebar asks about `$0`, the element chosen in the Elements panel, which only an expression in `inspectedWindow.eval` can read.

The seek check: the panel (or `eligian_inspect`) puts a plan in `sessionStorage` (`CHECK_KEY`) and reloads the page. The agent of that page load takes the engine before it starts (`prepareCheck`), so nothing of the page's own start, or of the route in its URL, is in the result. A path has a page load of its own, because a jump leaves in the page what it does not undo.

## Gotchas
- **The agent costs a page nothing until a panel asks.** It listens to the eventbus only while it is polled (a 5 s lease). Keep it so.
- **The page is not trusted.** Every answer goes through `parsePollResponse` / `parseDescription`, and page data is drawn as text only.
- **Never run page code for a preview** (`agent/preview.ts`): no getters, no `toString`.
- **`dangerouslySetInnerHTML` does nothing**: the build takes it out of Preact (`wxt.config.ts`). Mozilla's linter must have no warnings: the publish workflow stops at one
- **Never import `preact/compat`**: it turns every `onChange` of an input into `onInput`, for the whole panel.
- **A `useComputed` must read its signal on every run.** One that checks a prop first and stops there is never computed again.
- Subscribe to the engine's `error` event with `{ forwardOnly: true }`; otherwise Eligius stops logging errors to the console.
- What must survive a reload of the page goes in `session.view`, not in a component: the views unmount while the page loads.
- A called action works on a copy of the operation data, so it never takes the caller's `selectedElement` away.
- **`takeRecords()` before and after every operation** is what separates its changes from those of others. An operation that takes time has given back control after its first microtask: from then on `workingOn` decides.
- A new operation of Eligius that changes no element goes in `CHANGES_NO_ELEMENT`; a spec compares the list with `eligius/metadata`.
- jsdom shows neither layout nor the real `inspectedWindow`: try a change of the panel in Chrome and in Firefox too.

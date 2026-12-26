# AGENTS.md: devtools

Local context for Eligius DevTools, the browser extension (spec 062, `specs/062-devtools/roadmap.md`). Root rules in [`../../AGENTS.md`](../../AGENTS.md) still apply.

WXT (Vite), Preact with signals, Manifest V3 in every browser. It imports nothing of the other packages, and only types of `eligius` outside the tests.

## Commands
- `pnpm -C packages/devtools run build`: `dist/chrome-mv3` and `dist/firefox-mv3` (also part of `pnpm build`); `dev` / `dev:firefox` start a browser with the extension and rebuild on change
- `pnpm -C packages/devtools test` · `run typecheck` (part of the root `typecheck:tests`, not of `pnpm typecheck`)

## Layout (`src/`)
- `protocol.ts`: the messages, and the checks on what the page answers
- `agent/`: runs in the page (`entrypoints/agent.content.ts`, world `MAIN`, `document_start`). `agent.ts` is the `__ELIGIUS_DEVTOOLS_HOOK__` that Eligius registers its engines with
- `panel/`: the Preact panel. `session.ts` polls the agent; `connection.ts` is what it needs of a page; `inspected-page.ts` is the only file with browser APIs
- `__tests__/`: the agent and the whole panel on a real engine in jsdom (`engine-fixture.ts`, whose `TestPage` stands in for the browser)

There is no background script and no messaging: the panel calls the agent with `inspectedWindow.eval` and gets JSON text back.

## Gotchas
- **The agent costs a page nothing until a panel asks.** It listens to the eventbus only while it is polled (a 5 s lease). Keep it so.
- **The page is not trusted.** Every answer goes through `parsePollResponse` / `parseDescription`, and page data is drawn as text only.
- **Never run page code for a preview** (`agent/preview.ts`): no getters, no `toString`.
- **Never import `preact/compat`**: it turns every `onChange` of an input into `onInput`, for the whole panel.
- **A `useComputed` must read its signal on every run.** One that checks a prop first and stops there is never computed again.
- Subscribe to the engine's `error` event with `{ forwardOnly: true }`; otherwise Eligius stops logging errors to the console.
- jsdom shows neither layout nor the real `inspectedWindow`: try a change of the panel in Chrome and in Firefox too.

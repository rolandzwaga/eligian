# Eligius DevTools

A panel in the browser's developer tools for presentations that run on [Eligius](https://github.com/rolandzwaga/eligius), such as those written in [Eligian](https://eligian.dev). It works in Chrome, Edge and Firefox.

- **Timelines**: every timeline with its actions and routes. The running actions are lit; drag the playhead, or step to the next start, end or route.
- **Events**: what the presentation broadcasts, with arguments and position. Filter by a part of the name or topic; `-word` leaves events out.

It needs Eligius 4.8 or later in the page.

## Install

The extension is not in the browser stores yet. Build it from this repository:

```bash
pnpm install
pnpm -C packages/devtools run build
```

- **Chrome, Edge** (111 or later): open `chrome://extensions`, turn on *Developer mode*, choose *Load unpacked* and pick `packages/devtools/dist/chrome-mv3`.
- **Firefox** (128 or later): open `about:debugging#/runtime/this-firefox`, choose *Load Temporary Add-on* and pick `packages/devtools/dist/firefox-mv3/manifest.json`. Firefox removes it when it closes.

## Use

1. Open a presentation, for example with `eligian dev main.eligian`.
2. Open the developer tools (F12) and choose the **Eligius** panel.

Click an action for its operations; double-click it to go to its start. When a page has several engines, choose one in the toolbar.

On `localhost` and `127.0.0.1` the panel works at once. On any other site it asks you to press **Reload with DevTools**: the tool has to be in the page before the presentation starts. That counts for one page load, and the extension asks for no access to the site.

## What it does not show

- **Events from before the panel was opened.** Reload the page with the panel open to see them.
- **Presentations in an `<iframe>`.** Open the frame's address in a tab of its own.
- **Marks** (`mark intro at 5s`). They are names in the Eligian program and not in the compiled configuration.
- An action is lit when the position is within its time. An action that another one started with `startAction` has no time of its own and is not in the timeline.

The extension sends nothing anywhere. In a page it slows nothing down until its panel is open.

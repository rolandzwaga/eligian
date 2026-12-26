# Eligius DevTools

A panel in the browser's developer tools for presentations that run on [Eligius](https://github.com/rolandzwaga/eligius), such as those written in [Eligian](https://eligian.dev). It works in Chrome, Edge and Firefox.

- **Timelines**: every timeline with its actions and routes. The running actions are lit; drag the playhead, or step to the next start, end or route.
- **Operations**: record what every operation gets and leaves behind, also inside the actions it calls. A failed one shows its error, and when there was no selected element, the operation that took it away.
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

### Find out what an operation did

1. Choose the **Operations** tab and press **Reload and record**. *Record* starts from now on, without a reload.
2. Play, step or seek to the moment.
3. Click an operation for its data before and after. Changed values are marked.

The filter takes parts of the operation, the action, the values and `failed`; `-word` leaves operations out. Recording slows a presentation down, and stops when you close the panel.

### Go to the source

On a page of `eligian dev` (CLI 1.8 or later) every action and operation has a link to its line in the `.eligian` file, also in libraries, and the marks are in the timeline. The links open VS Code; choose VS Code Insiders, VSCodium, Cursor or Windsurf in the *Operations* tab. The browser asks before it opens the editor.

On `localhost` and `127.0.0.1` the panel works at once. On any other site it asks you to press **Reload with DevTools**: the tool has to be in the page before the presentation starts. That counts for one page load, and the extension asks for no access to the site.

## What it does not show

- **Events from before the panel was opened.** Reload the page with the panel open to see them.
- **Presentations in an `<iframe>`.** Open the frame's address in a tab of its own.
- **Marks and source links on a published page.** Only `eligian dev` knows the program.
- **Operations that ran before you pressed Record**, and an action that was already running then.
- **More than the last 5,000 operations**, or more than 40 values of one operation.
- An action is lit when the position is within its time. An action that another one started with `startAction` has no time of its own and is not in the timeline.

The extension sends nothing anywhere. In a page it slows nothing down until its panel is open.

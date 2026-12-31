# Eligius DevTools

A panel in the browser's developer tools for presentations that run on [Eligius](https://github.com/rolandzwaga/eligius), such as those written in [Eligian](https://eligian.dev). It works in Chrome, Edge and Firefox.

- **Timelines**: every timeline with its actions and routes. The running actions are lit; drag the playhead, or step to the next start, end or route.
- **Operations**: record what every operation gets and leaves behind, also inside the actions it calls. A failed one shows its error, and when there was no selected element, the operation that took it away.
- **Element history**: choose an element in the browser's own *Elements* or *Inspector* panel and see which operations worked on it, and what each one changed.
- **Seek check**: compare the page after a jump to a position with the page after playing to it, and see which operation makes the difference.
- **Events**: what the presentation broadcasts, with arguments and position. Filter by a part of the name or topic; `-word` leaves events out.
- **Messages** between presentations, among the events: `message` for one that arrived, `message-sent`, and with the reason `message-not-sent` and `message-refused`. Filter on `message` to see only those.

It needs Eligius 4.8 or later in the page, and 4.14 for the messages that are sent or refused.

## Install

The extension is not in the browser stores yet. Build it from this repository:

```bash
pnpm install
pnpm -C packages/devtools run build
```

- **Chrome, Edge** (111 or later): open `chrome://extensions`, turn on *Developer mode*, choose *Load unpacked* and pick `packages/devtools/dist/chrome-mv3`.
- **Firefox** (142 or later): open `about:debugging#/runtime/this-firefox`, choose *Load Temporary Add-on* and pick `packages/devtools/dist/firefox-mv3/manifest.json`. Firefox removes it when it closes.

## Use

1. Open a presentation, for example with `eligian dev main.eligian`.
2. Open the developer tools (F12) and choose the **Eligius** panel.

Click an action for its operations; double-click it to go to its start. When a page has several engines, choose one in the toolbar.

### Find out what an operation did

1. Choose the **Operations** tab and press **Reload and record**. *Record* starts from now on, without a reload.
2. Play, step or seek to the moment.
3. Click an operation for its data before and after. Changed values are marked.

The filter takes parts of the operation, the action, the values and `failed`; `-word` leaves operations out. Recording slows a presentation down, and stops when you close the developer tools.

### Find out why an element looks the way it does

1. Choose the element in the **Elements** panel (Firefox: **Inspector**).
2. Open the **Eligius** tab beside *Styles* and *Computed*. It can be behind the **»**.
3. Press **Reload and record**, and play or seek to the moment.

The newest change is at the top, with the operation, its position, and the call in the timeline when it was in a called action. What an animation changes over time is one entry with the last value. *Outside an operation* is the work of a controller, a renderer or a script of the page.

The history is about the element itself. When it is hidden or moved together with what is around it, choose the element around it.

### Find out why the page is different after a jump

A presentation must look the same at a position whether you play to it, jump to it or open a link to it. An operation that is not undone at the end of its action breaks that.

1. Go to the timeline, choose the **Seek check** tab and press **Check**.
2. Wait. It loads the page three times, and once more for every route of the timeline, so leave the page alone and in front.
3. Read what differs: a class, the style, the text, or whether an element is visible, with the operation that made it so on each way.

It looks at every start, end and route of the timeline, and at the elements that have an `id` in the layout. The page then stands still; reload it to go on where you were. When an element differs at several positions, start with the latest.

`eligian smoke --determinism` makes the same comparison without a browser. The panel does it with the real styles, media and layout, also on a published page.

### Go to the source

On a page of `eligian dev` (CLI 1.8 or later) every action and operation has a link to its line in the `.eligian` file, also in libraries, and the marks are in the timeline. The links open VS Code; choose VS Code Insiders, VSCodium, Cursor or Windsurf in the *Operations* tab. The browser asks before it opens the editor.

### On other sites

On `localhost` and `127.0.0.1` the panel works at once. On any other site it asks you to press **Reload with DevTools**: the tool has to be in the page before the presentation starts. That counts for one page load, and the extension asks for no access to the site.

## What it does not show

- **Events from before the panel was opened.** Reload the page with the panel open to see them.
- **Presentations in an `<iframe>`.** Open the frame's address in a tab of its own.
- **Marks and source links on a published page.** Only `eligian dev` knows the program.
- **Operations that ran before you pressed Record**, and an action that was already running then.
- **More than the last 5,000 operations**, or more than 40 values of one operation.
- **Changes in a shadow root or an `<iframe>`**, and more than the last 200 entries of one element.
- **Who made a change that comes later.** A change goes to an operation that still runs, or to the last `tween` or `runChoreography` on the element. When a controller changes the same style at that time, it is counted with it. An operation of your own that starts something and ends is only credited with what changed before it ended.
- **Every difference after a jump.** The seek check does not see elements without an `id`, what is drawn on a canvas, or the style of an element that is hidden on every way. Elements that keep moving while the presentation stands still are named, but not compared.
- An action is lit when the position is within its time. An action that another one started with `startAction` has no time of its own and is not in the timeline.

The extension collects nothing and sends nothing anywhere. In a page it slows nothing down until its panel is open.

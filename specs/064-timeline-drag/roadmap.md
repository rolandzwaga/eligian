# Roadmap: drag to edit in the timeline view (spec 064)

From 2026-12-27 (extension 1.5.0, VS Code on Windows 11).

## 1. Goal and non-goals

### Goal

Drag a bar, an edge of a bar, a route or a mark in the *Eligian Timeline* view, and the times in the source change with it.

- **What is drawn during the drag is what is there after it.** Nothing moves when the edited source comes back: not the bar, not its row, not the scale.
- An edit changes as little as possible and keeps what the author wrote. Most times in this repository's own programs are attached to a label (`assembly + 0.2s..assembly + 8s`: about 370 events, against 166 with plain numbers), so those have to stay attached.
- One drag is one undo step.

### Non-goals

- Adding, deleting, copying or reordering events by mouse.
- Changing the delay between the items of a stagger, or a `duration` of the timeline.
- Dragging in the preview, or in Eligius DevTools.

## 2. What a drag changes

| The time | After a drag of 0.5 s | Why |
|---|---|---|
| `2s`, `500ms`, `2` | `2.5s`, `1000ms`, `2.5` | The unit stays; seconds when that would give a long fraction (`1m` + 1 s → `61s`) |
| `intro.end + 2s` | `intro.end + 2.5s` | Only the number changes |
| `intro.end` | `intro.end + 0.5s` | The event stays attached; dragged back, the offset goes again |
| `@beat`, `@beat * 2` | `@beat + 0.5s`, `@beat * 2 + 0.5s` | The constant keeps its value for everything else that uses it |
| `+1s` | `+1.5s`; before the previous event's end: `+0s - 0.5s` | From the end of the previous event |
| `at 2s for 3s` | whole: `2.5s for 3s`; end: `2s for 3.5s`; start: `2.5s for 2.5s` | The other edge stays |
| Sequence item | whole: the item before it gets longer; end: this one; start: both, only the boundary moves | An item has a length and no position. The first item can only change its end |
| Stagger | whole: `at …` (added when missing), end: `for …` | The items share one start and one length |
| Open range | whole and start: only the start; end: `intro.start..` → `intro.start for 4s` | It gets a length. Not when something after it counts from the previous event (`+1s`, a sequence, a stagger without `at`): that would move |
| Route, mark | only the start | They have no end |

Limits: nothing that moves gets before 0, and no bar that gets shorter gets shorter than one step of the grid. This holds for the attached events too. A route or mark that is dragged, and those attached to it, stay in the timeline: past its end (`lastPosition`: the duration, or the length of the file) they are an error. A bar has no such limit, so a mark can still end up outside when the last event gets shorter; it is red then, and can be dragged back.

The name of a route or mark is what it is dragged by, so it is always in sight when its line is: right of the line, left of it at the side of the view, and next to a name that is in the way (`nameOffsets`).

## 3. How it works

1. **Press.** The view asks the language server what moves along (`eligian/timelineGrab`): for each bar, route and mark, how far it moves per second of the drag. Times are sums of times, so one number holds for any distance. The server resolves the timeline twice, the second time with the dragged times nudged by one second (`nudge` in `time-resolver.ts`).
2. **Drag.** The view draws everything at `position + rate × distance` (`timeline-view-drag.ts`). A bar never leaves its lane. Where bars of a lane overlap, the lane opens up and shows them below each other: the dragged one stays where it is, the other is directly below it. With the old times back, everything is back (`settle`).
3. **Drop.** The view leaves everything where it is and asks for the edits (`eligian/timelineEdit`), made from the same list of times as the rates. The extension applies them as one `WorkspaceEdit`.
4. The timelines of the new version come back and draw the same picture. The scale stays; *Fit* in the header shows the whole timeline again.

*Zoom*: Ctrl + wheel changes the scale of one timeline around the pointer. On a timeline of 130 s in a view of 1,000 pixels, a pixel is 0.13 s and the grid 0.5 s; zoomed in to 10 s the grid is 0.05 s.

Every request names the version of the document that the view shows. The server answers when its AST belongs to that version, and says no when the document has changed since.

In a program as large as the tour the server is busy for up to half a second after an edit. Two things follow from that:

- A press in that time is kept, and starts when the edited source is back. It used to do nothing.
- An update from before the drop can still arrive after it. The view ignores it and waits for the answer to its own drop (`isDropped`); otherwise the bar would jump back for a moment.

## 4. The first prototype, and why it was thrown away

It moved only the dragged bar and sent the edit. Every time it wrote was right (1,586 edits, 0 wrong), and it was unusable, because the check looked at the source and not at the screen:

- After a drop the rows were packed again: the *other* bar went to another row, out of sight in a low panel.
- A timeline that got longer was drawn at another scale, so no bar was where it was dropped.
- Attached events jumped after the drop.
- A release outside the view was missed, and the next press moved the bar of the drag before it.

### The second one: right times, wrong rows

What was dragged onto another bar took "the nearest free row". In the tour the chapters touch each other in the top row, with 17 to 172 rows of open ranges below them, so that row was the last one, out of sight. The new row was kept, so a bar that was dragged back did not come back. The checks compared the drop with the picture a second later, and both had the bar at the bottom. Now they also compare the row with the one before the drag, and a drag there and back with the first picture.

## 5. Checks

- `timeline-edit.spec.ts`: each kind of time, its text, and that everything in the timeline is where the rates said.
- `timeline-view-drag.spec.ts`, `timeline-view.spec.ts`, `timeline-view-provider.spec.ts`: limits, snapping, rows, a missed release, a drop before the answer, a source that changed.
- By hand, 2026-12-27: 1,534 drags over every program in the repository, each compared with what was drawn, and back to the same text; and drags with a mouse in VS Code itself (a plain program, one with every kind of time, and the tour), comparing the position of every bar at the drop and a second later, and undo. Then 31 random drags on the tour, 0.1 s after each other: every one that hit a bar reached the source, and as many undos gave the original file.

## 6. Decided on 2026-12-27

1. `@beat` gets an offset (`@beat + 0.5s`); a drag never changes the constant.
2. An edge that snaps to another event gets a number, and is not attached to that event.
3. Dragging by keyboard: section 7.

## 7. With the keyboard

The keys work on the same drag as the mouse (`takeHit`, `drag`, `drop`), so the rows, the limits and the edit are the same. A drag is one undo step however many keys it took.

| Key | On a bar, route or mark | While it is taken |
|---|---|---|
| Arrows | to the next one in the row, or the nearest in the next row; the names of routes and marks are above the first row | ← → move along the grid; with Shift ten steps, with Ctrl (or Alt) 0.01 s |
| Space | take the whole | let go |
| S, E | take the start, the end | |
| Enter | go to the source | let go |
| Escape | | put it back |

- **Tab stops once in every timeline**, at the item that had the focus last: the tour has timelines of 182 bars.
- **Alt + arrow is not in the help**: in VS Code it goes back and forward, and a view cannot keep a key from VS Code.
- **Keys during an edit are kept** until the source is back, like a press of the mouse.
- **A click** on a bar shows its source and leaves the focus on the bar, as in the lists of VS Code. It used to go to the editor, which then got the keys. Enter, or a click on the name of the timeline, goes to the editor.
- **The focus**: a redraw gives it back to the same item, only when the view has it, so typing in the editor is not disturbed. VS Code takes the focus from the element before the view loses it, so the view remembers the item at that moment.
- **Undo**: the undo command works on what has the focus. The extension gives the focus to the source, undoes, and gives it back.
- When the focus leaves the view during a drag, the bar stays where it is drawn, like a missed release of the mouse.

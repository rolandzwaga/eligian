# Storyboard — Chapter 6: Engine Reach

> Teaches the five ways an Eligian presentation reaches **past the timeline clock** into the Eligius engine's
> runtime: the **eventbus** (`broadcastEvent(eventArgs, eventName)`, one bus that every listener, the engine
> included, hears), **`on event` actions** (logic fired by an event instead of a time, with an optional `topic`),
> **interactions** (`on <event> "<sel>" navigate | play | pause | toggle | stop | seek | run …`) and **`on key`**,
> **controllers** (`addController`, positional parameters, eleven of them), and **your own JavaScript** (a host
> operation and a host renderer from the `extensions` module). Plus **locales**: a LabelController rendering a key
> in the active language, and the **canvas**: a `CanvasController` running the host renderer `Orbit`, attached once
> in the program's `init` block, turned by `animateParameter`, with a `PinnedLabelController` label that follows the
> point the renderer projects.
> **Self-demonstration:** the tour's own chrome is built from these. Every card and back button is an `on click …
> navigate`, Esc / space / r are this chapter's own `on key` lines, and the hub title is a LabelController. In the
> chapter itself the ping button is wired in `on enter` with `run` and answered by an `on event` handler, the
> greeting is a real LabelController with two buttons that switch the language live, a click on the clock has
> `host.js` stamp it, and the orbit on the canvas is drawn by `host.js`.

---

## 0. Stage layout (shared)

Same per-chapter-view architecture as Chapter 1 (see `chapter-01-timeline-and-time.md` §0): `#ch5` is a
`section.view.chapter` inside `#stage` with its own `header.chrome` (back button `#c5-to-hub`, an 8-dot progress rail
with dot 6 current, the label `06 · Engine Reach`), `section.code-pane` of pre-tokenized `pre#c5-code-*.code`
blocks, `section.effect-pane` of `div#c5-fx-*.fx` panels and a `div.callout-layer` of `div#c5-cl-*.callout` chips.
The shared `#narration` and `#progress` sit outside the views. The view keeps its id `#ch5` and the `c5-` prefix; the
display number (06) follows the hub order.

**Ids and classes:** ids come from `layout.html`, classes from `tour.css`; both are checked, also through action
parameters (spec 056).

**View management:** the chapter shows and hides its view only through its lifecycle blocks:
`on enter [ enterChapter("#ch5") … ]` shows the view and the narration and attaches the ProgressbarController to
`#progress-fill`; `on leave [ … leaveChapter("#ch5", "#c5-to-hub") ]` hides them, resets the view (`resetChapter`:
removes `.in`, `.typing`, `.active`, `.show`, `.spot`, `.lit`, `.muted` inside it) and removes every controller of the
skeleton (three KeyboardControllers on `#stage`, the back button's listener, the ProgressbarController). This chapter
attaches five more controllers in `on enter` (the ping button's, the two language buttons' and the clock's listeners,
the greeting's LabelController) and removes them itself in `on leave`, before `leaveChapter`; first it switches the
language back to en-US, because the language otherwise persists into the hub. The canvas's two controllers (the
`CanvasController` on `#c5-fx-orbit`, the `PinnedLabelController` on `#c5-fx-pin`) are not the chapter's: the
program's `init` block attaches them once, at `engine.init()`, and they stay, so neither a loop, a backward seek nor a
second visit recreates the canvas. Hub card `#card-ch5` (and key `6`) `navigate`s to `"Engine Reach"`.

### Shared and chapter-local actions

Reuses the library unchanged (`revealBlock`, `spotlight`, `clearSpots`, `callout`, `narrate`, `demo`, and the
chapter skeleton's `enterChapter`, `replayChapter`, `leaveChapter`; table in `chapter-01-timeline-and-time.md` §0).
Chapter-local, in `tour.eligian` (the earlier `ch5WireButton`, which a beat ran, is gone: the button is wired in
`on enter`; so is the clock, whose `ch5Stamp` beat 8 used to call):

```eligian
action ch5BroadcastPing() [
  // broadcastEvent(eventArgs, eventName): the array first
  broadcastEvent(["#c5-fx-panel"], "tour-ping")
]

on event "tour-ping" action ch5OnPing(target) [   // target ← eventArgs[0]
  selectElement(target)
  addClass("in")
]

action ch5Stamp() [ stampTime("#c5-fx-clock") ]   // a host operation (host.js), run by a click on the clock

action ch5Dutch() [ broadcastEvent(["nl-NL"], "language-change") ]     // LabelControllers re-render
action ch5English() [ broadcastEvent(["en-US"], "language-change") ]
```

`stampTime` is declared in the program head (`extensions "./host.js" { operation stampTime(selector: string)
function shout renderer Orbit }`, Chapter 05) and exported by `host.js`, which writes
`new Date().toLocaleTimeString()` into the element `operationData.selector` names. The program head also holds the
canvas's `init` block (beats 9–10):

```eligian
init [
  selectElement("#c5-fx-orbit")
  addController("CanvasController", "Orbit", "orbit")       // renderer, then target
  selectElement("#c5-fx-pin")
  addController("PinnedLabelController", "orbit", "moon")   // target, then anchor
]
```

`Orbit` is exported by `host.js` (`export const renderers = { Orbit }`): a canvas 2D renderer with one parameter,
`angle` (degrees), that draws a circle and a moon dot at that angle and projects one named anchor, `moon`, the dot's
position on the canvas.

---

## 1. Segment beats

The beats play on the raf clock; `space` pauses and resumes, `r` replays the chapter (`replayChapter`: reset the
view, then seek to 0), `Esc` or `← Hub` go back to the hub. A beat = narration swap + code block + spotlight +
callout + effect panel. The chapter is one sequence of labelled items, the last beat an open range after it, then
each beat's reveals as open ranges:

```eligian
timeline "Engine Reach" in "#stage" using raf duration b11.start + 8s {
  on enter [
    enterChapter("#ch5")
    on click "#c5-to-hub" navigate "Hub"
    on key "Escape" navigate "Hub"
    on key "space" toggle
    on key "r" run replayChapter("#ch5")
    on click "#c5-fx-ping" run ch5BroadcastPing() // the live button, wired once per visit
    on click "#c5-fx-lang-nl" run ch5Dutch() // live language switch
    on click "#c5-fx-lang-en" run ch5English()
    on click "#c5-fx-clock" run ch5Stamp() // the host operation, on a click: a stamped time differs on every run
    selectElement("#c5-fx-label-text") // the span, not the panel: LabelController replaces its element's content
    addController("LabelController", "tour.greeting") // real locales
  ]
  on leave [
    broadcastEvent(["en-US"], "language-change") // the language persists across timelines: back to the default
    with "#c5-fx-ping" { removeControllerFromElement("DOMEventListenerController") }
    with "#c5-fx-lang-nl" { removeControllerFromElement("DOMEventListenerController") }
    with "#c5-fx-lang-en" { removeControllerFromElement("DOMEventListenerController") }
    with "#c5-fx-clock" { removeControllerFromElement("DOMEventListenerController") }
    with "#c5-fx-label-text" { removeControllerFromElement("LabelController") }
    leaveChapter("#ch5", "#c5-to-hub")
  ]

  sequence each [ clearSpots() ] {
    for 7s as b1 [ … ]         // beat 1
    for 8s as b2 [ … ]
    for 9s as b3 [ … ]
    for 8s as b4 [ … ]
    for 8s as b5 [ … ]
    for 8s as b6 [ … ]
    for 9s as b7 [ … ]
    for 8s as b8 [ … ]         // host code: the clock is stamped on a click
    for 8s as b9 [ … ]         // the canvas
    for 8s as b10 [ … ]        // … animateParameter("orbit", "angle", 0, 360, "easeInOutSine") …
  }

  // Beat 11 — recap: the hub was built from these (81–89 s)
  at b10.end.. as b11 [
    clearSpots()
    …                          // narrate, spotlight
  ] [
    clearSpots()
  ]

  // Reveals: each beat's code block and effect stay in from the beat's start
  // until the chapter is left.
  at b1.start.. revealBlock("#c5-code-overview")
  at b1.start.. demo("#c5-fx-doors")
  …                            // b2 … b10
  at b11.start.. revealBlock("#c5-code-recap")
  at b11.start.. demo("#c5-fx-done")
}
```

7 + 8 + 9 + 8 + 8 + 8 + 9 + 8 + 8 + 8 = 81 s of sequence; the recap is an **open range** (`at b10.end..`): it starts
where beat 10 ends and stays until the chapter is left, so its line stays on screen after the chapter ends, and it is
not counted in the inferred duration. The header's `duration b11.start + 8s` makes the **89 s** the
ProgressbarController reads. The recap's end block, `clearSpots()`, runs when a seek goes back before 81 s. Every
`revealBlock` / `demo` is an open range too: both are endable actions (`presentation.eligian`) whose end part
removes `typing` / `in` and `active` again, so a seek back before a reveal hides it, and every position looks the same
whether the playhead played there, seeked straight there or seeked back from the end (`eligian smoke --determinism`).
Beats 3 and 10 have no `demo` of their own: their panels (`#c5-fx-bus`, `#c5-fx-canvas`) are the ones beats 2 and 9
revealed, still in. The labels `b1` … `b11` are scoped to this timeline.

### Beat 1 — five doors past the clock (0–7 s, `as b1`)

- **Narration:** "Everything so far fired on the clock. A presentation also reacts — to clicks, keys, events, and to
  your own code. That's engine reach."
- **Code** `#c5-code-overview`:
  ```eligian
  broadcastEvent([args], "name")            // 1. the eventbus
  on event "name" action H(p) [ … ]         // 2. react to it
  on click "#btn" run ping()                // 3. interactions
  addController("…Controller", …)           // 4. attach behaviour
  extensions "./host.js" { operation … }    // 5. your own JavaScript
  ```
- **Callout:** `#c5-cl-over` (a block chip on the code block) "five doors past the clock".
- **Effect pane** `#c5-fx-doors`: chips `eventbus` `on event` `interactions` `controllers` `host code`.

### Beat 2 — the eventbus (7–15 s, `as b2`)

- **Narration:** "broadcastEvent puts a message on the engine's bus. Whoever listens for that name reacts: your on
  event handlers, controllers — and the engine itself."
- **Code** `#c5-code-eventbus`:
  ```eligian
  broadcastEvent(["#c5-fx-panel"], "tour-ping")          // eventArgs first, then the name
  broadcastEvent(["Hub", 0], "request-timeline-uri")     // the engine listens: switches to "Hub"
  ```
- **Spot / callout:** `#c5-tok-bcast`; `#c5-cl-bus` "one bus, many listeners; request-timeline-uri is a broadcast the
  engine answers by switching".
- **Effect pane** `#c5-fx-bus`: the ping button and its (hidden) panel; the button is already live.
- **Why "a broadcast":** the engine registers `request-timeline-uri` as an eventbus *listener*
  (`_onEventbusEvent`), not as a request responder; the eventbus requests (`request-engine-root`, `request-action`, …)
  are internal to operations and cannot be reached from `broadcastEvent`. The parameter order is
  `broadcastEvent(eventArgs, eventName, eventTopic?)` (the operation registry).

### Beat 3 — `on event` (15–24 s, `as b3`) ⭐ self-demo

- **Narration:** "An on event action runs when its event fires, not at a time. Click the button: it broadcasts
  tour-ping, and this handler reveals the panel."
- **Code** `#c5-code-onevent`:
  ```eligian
  on event "tour-ping" action ch5OnPing(target) [
    selectElement(target)        // target ← eventArgs[0]
    addClass("in")
  ]

  on event "tour-ping" topic "demo" action ch5OnDemo(target) [ … ]   // topic namespaces the event
  ```
- **Spot / callout:** `#c5-tok-onevent`; `#c5-cl-on` "params map to eventArgs by position · topic "x" namespaces ·
  parentheses optional with no params".
- **Effect pane** `#c5-fx-bus` (REAL): click `#c5-fx-ping` and `#c5-fx-panel` appears. The path is
  `on click "#c5-fx-ping" run ch5BroadcastPing()` (attached in `on enter`) → `broadcastEvent(["#c5-fx-panel"],
  "tour-ping")` → `ch5OnPing` (`target` ← `eventArgs.0`) → `addClass("in")`. The button works from the moment the
  chapter is entered, so a click in this beat always answers; the listener is removed in `on leave`, so a second visit
  still has one listener: one click, one reveal.
- The `topic` line is display only (the tour has one `tour-ping` handler); it passes `check` next to the real handler.

### Beat 4 — interactions (24–32 s, `as b4`) **new**

- **Narration:** "on &lt;event&gt; on an element runs a verb: navigate, play, pause, toggle, stop, seek, or run an
  action. The hub cards and this button are written that way." (The narration is written with `&lt;` / `&gt;`:
  `narrate` writes HTML, so a literal `<event>` would be an element.)
- **Code** `#c5-code-interact`:
  ```eligian
  on click "#card-ch1" navigate "Timeline & Time"      // switch timelines
  on click "#card-ch3" navigate "Logic" at b4.start    // a position: the target's labels
  on click "#c5-fx-ping" run ch5BroadcastPing()        // start an action
  on click "#play" toggle                              // play · pause · toggle · stop
  on dblclick "#stage" seek intro.end                  // labels of this timeline
  ```
- **Spot / callout:** `#c5-tok-run` (on `run`); `#c5-cl-interact` "any DOM event name; run arguments must be
  compile-time values; the action starts with eventTarget, eventKey and its arguments — nothing from the surrounding
  block".
- **Effect pane** `#c5-fx-interact`: chips `click → navigate` `click → run`.
- **Real code:** the chapter's own `on enter` (the back button, the ping button, the language buttons, the clock) and
  the hub's cards. The `toggle`, `seek` and `navigate … at` lines are display only. Each `on <event>` compiles to
  `selectElement` + `getControllerInstance("DOMEventListenerController")` + `addControllerToElement`; `navigate`
  runs a generated action that broadcasts `request-timeline-uri` (`__nav__hub_4717fc8c` for `"Hub"`), the verbs a
  generated `__on__<verb>` action (`__on__toggle`), and `run` the action itself with its arguments as
  `actionOperationData`. A runtime argument is an error (re-captured with `eligian check`):
  `A 'run' argument must be known when the listener is attached (a literal or constant): 'x' is a runtime value`
  (`run_runtime_argument`).

### Beat 5 — keys (32–40 s, `as b5`) **new**

- **Narration:** "on key binds keyboard shortcuts — Escape takes you to the hub, space pauses, r replays, in every
  chapter."
- **Code** `#c5-code-keys`:
  ```eligian
  on key "Escape" navigate "Hub"
  on key "space" toggle
  on key "r" run replayChapter("#ch5")                 // reset, then seek 0s
  on key "shift+right, pagedown" seek intro.end        // hotkeys syntax
  on key "Escape" in "#dialog" stop                    // only while focus is inside #dialog
  ```
- **Spot / callout:** `#c5-tok-key` (on the first `key`); `#c5-cl-keys` "a KeyboardController; unknown names are
  errors; input fields are ignored".
- **Effect pane** `#c5-fx-keys`: key caps (`.keycap`) `Esc` `␣` `r`.
- **Real code:** the first three lines are this chapter's own (every chapter has them); the last two are display
  only. Without `in`, the KeyboardController sits on the timeline container (`#stage`), which is why `leaveChapter`
  removes three KeyboardControllers there. An unknown key name reports
  `Unknown key 'foo' in "foo". Use key names such as "ArrowRight", "space", "Enter", "Escape", "PageDown", "F1", a letter or digit, joined to modifiers (shift, alt, ctrl, meta) with '+' and separated by ','`
  (`unknown_key`). The KeyboardController ignores presses in `input`, `select`, `textarea` and contenteditable
  elements (its documentation in the engine).

### Beat 6 — controllers (40–48 s, `as b6`)

- **Narration:** "Under both forms sits a controller: lasting behaviour attached to a selected element. This is what
  on click desugars to — one of eleven."
- **Code** `#c5-code-controller`:
  ```eligian
  selectElement("#c5-fx-ping")
  addController("DOMEventListenerController", "click", ["ch5BroadcastPing"])   // positional: event, then actions
  // on leave:
  removeControllerFromElement("DOMEventListenerController")
  ```
- **Spot / callout:** `#c5-tok-ctrl`; `#c5-cl-ctrl` "DOMEventListener · Keyboard · Label · Lottie · MutationObserver ·
  Navigation · Progressbar · Routing · Subtitles · new in 4.4: CanvasController · PinnedLabelController".
- **Effect pane** `#c5-fx-ctrl`: eleven chips, one per controller of the installed eligius, each with its full name in
  `data-controller` (`DOMEventListenerController` … `CanvasController`, `PinnedLabelController`); the tour-canvas test
  compares them with the controller metadata.
- **Positional parameters:** `addController(name, …params)` takes the controller's parameters in order after the name.
  The object form `addController("DOMEventListenerController", { eventName: "click", actions: [...] })` compiles
  without an error to the wrong data (`eventName: { eventName: …, actions: … }`), so the snippet uses the positional
  form. The engine never detaches a controller on a timeline switch; `removeControllerFromElement` removes one
  controller of that name from the selected element, which is what every `on leave` of the tour does.

### Beat 7 — locales (48–57 s, `as b7`) ⭐ self-demo

- **Narration:** "locales make text translatable: a LabelController renders a key in the active language. This label —
  and the hub title — are real ones: click nl-NL and it switches."
- **Code** `#c5-code-label`:
  ```eligian
  locales "./locales.json"                            // every language, keyed by code

  selectElement("#c5-fx-label-text")
  addController("LabelController", "tour.greeting")   // the key is validated against the file
  on click "#c5-fx-lang-nl" run ch5Dutch()            // broadcastEvent(["nl-NL"], "language-change")
  ```
- **Spot / callout:** `#c5-tok-loc`; `#c5-cl-loc` "completion and did-you-mean on the key; Chapter 07 has the editor".
- **Effect pane** `#c5-fx-label` (REAL): `span#c5-fx-label-text`, filled by the LabelController `on enter` attached
  (`Hello from a LabelController`), and the sibling buttons `button#c5-fx-lang-en` (`en-US`) and
  `button#c5-fx-lang-nl` (`nl-NL`). A click on `nl-NL` runs `ch5Dutch`, whose `language-change` broadcast makes the
  engine's LocaleEventbusAdapter set the locale; every LabelController re-renders, so the span reads
  `Hallo van een LabelController`. The controller sits on the span, not on the panel, because it renders with
  `selectedElement.html(text)`, which would wipe the buttons. `on leave` broadcasts `language-change` with `en-US`,
  so the hub title is English again.
- **`locales.json`** (one file, every language keyed by its code): `en-US` / `nl-NL` with `hub.title`, `hub.tagline`
  (the hub's LabelControllers) and `tour.greeting`. A typo in the key reports
  `Unknown translation key: 'tour.greetin'. Did you mean: 'tour.greeting'?` (`unknown_label_id`).

### Beat 8 — host code (57–65 s, `as b8`) **new**

- **Narration:** "Your own JavaScript reaches in too: a host operation is called like a built-in. Click the clock:
  host.js stamps it."
- **Code** `#c5-code-host`:
  ```eligian
  extensions "./host.js" { operation stampTime(selector: string) }

  action ch5Stamp() [ stampTime("#c5-fx-clock") ]   // on enter: on click "#c5-fx-clock" run ch5Stamp()
  ```
- **Spot / callout:** `#c5-tok-host` (on `stampTime` in the declaration); `#c5-cl-host` "bundled by --bundle, dev,
  smoke and the preview (trusted workspaces)".
- **Effect pane** `#c5-fx-host` (REAL): `span#c5-fx-clock.fx-chip`, `--:--:--` until it is clicked: the
  `on click "#c5-fx-clock" run ch5Stamp()` of `on enter` runs `ch5Stamp()`, which writes the local time of that
  moment; every click stamps it again. The clock is live from the moment the chapter is entered and is unwired in
  `on leave`. No beat calls `ch5Stamp()`: a wall-clock stamp differs on every run, so a beat that wrote it would make
  the page depend on when, and by which path, the playhead got there. In an untrusted VS Code workspace the preview
  registers a stand-in that does nothing, so the chip keeps its placeholder there.

### Beat 9 — canvas (65–73 s, `as b9`) **new**

- **Narration:** "A canvas, drawn by your own code: a renderer declared in extensions, exported by host.js, attached
  once in init — drawn by host.js right now."
- **Code** `#c5-code-canvas`:
  ```eligian
  extensions "./host.js" { … renderer Orbit }      // declare the renderer
  export const renderers = { Orbit };               // host.js: the class that draws

  init [                                          // once, at engine.init()
    selectElement("#c5-fx-orbit")
    addController("CanvasController", "Orbit", "orbit")   // renderer, then target
  ]
  ```
- **Spot / callout:** `#c5-tok-canvas` (on `init`); `#c5-cl-canvas` "a CanvasController creates the canvas; init
  attaches it once, so loops and seeks never recreate it".
- **Effect pane** `#c5-fx-canvas` (REAL): `div#c5-fx-orbit` (12rem square, `position: relative`), into which the
  `CanvasController` prepends a canvas that fills it; `renderer Orbit` from `host.js` draws the circle and the moon
  dot at `angle` 0. In an untrusted VS Code workspace the preview registers a stand-in renderer that draws nothing, so
  the panel stays empty there.
- **Real code:** the `init` lines are the program's own (§0); the `export const renderers` line is `host.js`'s
  (JavaScript, shown in the block as the other half of the declaration, display only). `"orbit"` is the
  target name the frame-parameter operations and the pinned label address (beat 10); `"Orbit"` is the renderer.

### Beat 10 — frame parameters and a pinned label (73–81 s, `as b10`) **new**

- **Narration:** "The timeline drives the renderer: animateParameter in this beat drives angle; the moon label
  follows the point the renderer projects."
- **Code** `#c5-code-param`:
  ```eligian
  for 8s as b10 [
    animateParameter("orbit", "angle", 0, 360, "easeInOutSine")   // target, parameter
  ]

  // in init: a label pinned to a point the renderer projects
  selectElement("#c5-fx-pin")                       // inside #c5-fx-orbit
  addController("PinnedLabelController", "orbit", "moon")   // target, anchor
  ```
- **Spot / callout:** `#c5-tok-param` (on `animateParameter`); `#c5-cl-param` "setParameter sets once,
  animateParameter tweens over the event; a PinnedLabelController pins an element to an anchor".
- **Effect pane** `#c5-fx-canvas` again (REAL, still in from beat 9's `at b9.start.. demo("#c5-fx-canvas")`; this
  beat reveals only its code block, `at b10.start.. revealBlock("#c5-code-param")`): over the beat's 8 s `animateParameter` tweens
  `Orbit`'s `angle` from 0 to 360 with `easeInOutSine`, so the moon goes once round the circle; `span#c5-fx-pin`
  ("moon"), a child of the canvas host with no positioned element in between (the placement rule), is moved by the
  `PinnedLabelController` to the point `Orbit.project("moon", …)` returns, so the label follows the moon.
- **Real code:** the `animateParameter` line is beat 10's own; the pinned label's two lines are the program's `init`
  block (§0). `setParameter` (named in the callout) is not used by the tour.

### Beat 11 — recap (81–89 s, `as b11`)

- **Narration:** "Eventbus, on event, interactions, controllers, locales, host code, a canvas — the hub, its title and
  every click you made were built from these. Hub."
- **Code** `#c5-code-recap`:
  ```eligian
  on click "#card-ch1" navigate "Timeline & Time"   // ← every card you clicked
  addController("LabelController", "hub.title")     // ← the hub title you read
  on key "Escape" navigate "Hub"                    // ← the way back
  ```
- **Spot:** `#c5-tok-recap` (on `navigate`).
- **Effect pane** `#c5-fx-done`: "Chapter 6 ✓".
- **Real code:** the three lines are the hub's own (`timeline "Hub"`'s `on enter`) and every chapter's.
- **The beat itself** is the open range after the sequence (`at b10.end.. as b11 [ clearSpots() narrate(…)
  spotlight("#c5-tok-recap") ] [ clearSpots() ]`): its line and the "Chapter 6 ✓" card stay on screen after 89 s.

---

## 2. What this chapter must prove (acceptance)

1. `pnpm run check:examples` (`--max-warnings 0`), `pnpm run smoke:examples` and `pnpm run fmt:examples` pass;
   `smoke` reports `timeline 'Engine Reach': 12 positions ok` (the beat boundaries 0–89 s; `renderer Orbit` runs from
   the bundled `host.js` in jsdom against a stand-in 2D context: setup, parameters and projection run, nothing is
   drawn; `stampTime` runs only on a click, which smoke does not make), `eligian smoke --determinism` finds every
   position the same by play, straight seek and seek back, and the compiled timeline's duration is 89 s.
2. The controller-balance test (`tour-controllers.spec.ts`) passes: `on leave` removes exactly the controllers
   `on enter` adds (the skeleton's five DOMEventListener / Keyboard / Progressbar controllers and the chapter's four
   listeners, plus the LabelController on `#c5-fx-label-text`). The canvas's `CanvasController` and `PinnedLabelController` come from
   the program's `init` block and stay attached; they are not part of this balance.
3. In the browser: a click on the ping button during beat 3 reveals the panel; leaving and re-entering, a click is
   still one reveal. A click on `nl-NL` makes the label read `Hallo van een LabelController` and the language buttons
   stay; leaving shows the hub title in English. A click on `#c5-fx-clock` shows the time of the click.
4. The canvas (`tour-canvas.spec.ts`, its scenario `__fixtures__/tour-canvas.scenario.json`): seeking to 75 s, the
   `CanvasController` is attached to `#c5-fx-orbit`, the `PinnedLabelController` to `#c5-fx-pin`, `#c5-code-canvas`
   and `#c5-code-param` are revealed, `#c5-fx-canvas` is shown and `#c5-code-recap` is not; the chips of `#c5-fx-ctrl`
   show eleven controllers, the installed eligius's (`data-controller`); the tour has no shader; no text of the
   chapter keeps the old, smaller count. In a browser (`eligian dev examples/eligian-tour/tour.eligian --open`, or the
   preview in a trusted workspace): the canvas is drawn (the circle and the moon dot) at 65 s, and during beat 10 the
   moon goes once round the circle and the `moon` label follows the angle.
5. Every displayed snippet passes `eligian check --max-warnings 0` and `eligian smoke` in a scratch program, copied
   verbatim from `layout.html`, with each `…` filled with a body, against copies of the tour's `layout.html` (plus
   `#btn`, `#play` and `#dialog`), `tour.css`, `presentation.eligian`, `locales.json` and `host.js`; the interactions
   and keys snippets sit in an `on enter`, next to timelines `"Hub"`, `"Timeline & Time"` and `"Logic"` (with a label
   `b4`) and a label `intro` in their own timeline. The canvas snippets are the tour's own `init` block and beat 10;
   the `export const renderers` line is `host.js`'s and is not Eligian.
6. Leaving and re-entering, or pressing `r`, starts the chapter like the first visit; the canvas is not recreated
   (it was attached once, in `init`).

## 3. Verified in-engine and dogfooding finds

- **Compiled lifecycle** (re-checked in the compiled config): `on enter` adds the back button's listener, three
  KeyboardControllers on `#stage` (`Escape` → `__nav__hub_4717fc8c`, `space` → `__on__toggle`, `r` →
  `replayChapter` with `{ view: "#ch5" }`), the listeners on `#c5-fx-ping` (`ch5BroadcastPing`), `#c5-fx-lang-nl`
  (`ch5Dutch`), `#c5-fx-lang-en` (`ch5English`) and `#c5-fx-clock` (`ch5Stamp`) and the LabelController
  (`translationKey: "tour.greeting"`) on `#c5-fx-label-text`; `on leave` starts with
  `broadcastEvent { eventArgs: ["en-US"], eventName: "language-change" }`, removes the five chapter controllers and
  calls `leaveChapter`.
- **Live language switch:** settled from the engine source: the `language-change` broadcast makes the
  LocaleEventbusAdapter call `setLocale`, and LabelController re-renders on it; the preview's language picker sends
  the same broadcast. The language then persists across timelines, hence the switch back in `on leave`.
- **Host operation:** `smoke` bundles `host.js` with esbuild and registers `stampTime` in jsdom; it makes no
  clicks, so beat 8 plays without stamping. The stamp used to run at beat 8's start; a wall-clock text differs on
  every run, so the chip could never look the same by play, straight seek and seek back (`eligian smoke
  --determinism`). It now runs on a click only.
- **Host renderer:** the same bundle registers `renderers.Orbit`; under jsdom the 2D context is a stand-in, so
  `Orbit.render` returns early when `ctx.arc` is missing, and `project` reads `clientWidth` / `clientHeight` (0
  there), so the moon's projected point, and with it the label's style, stays constant across seeks.
- **History (kept as history):** two bugs were found and fixed while the first version of this chapter was built
  (see `KNOWN_ISSUES.md`):
  - **C8** 🔴 — event-action params compiled to `$operationData.eventArgs[n]` (bracket), which eligius cannot resolve
    → any handler reading an event arg threw at runtime. Fixed to dot-index `eventArgs.n`.
  - **V1** 🟠 — `on event` rejected any non-engine event name, blocking custom application events. Relaxed to allow a
    custom name that the program broadcasts itself (`tour-ping`).
  The first version also wired the button in beat 4 (a beat after the narration asked for the click, and again on
  every seek into beat 4) and showed the LabelController as an illustration only; both are replaced by the
  `on enter` wiring and the real `locales.json`.

## 4. Resolved decisions

- **Advance mode:** the beats play on the raf clock; `space` toggles, `r` replays, `Esc` / `← Hub` leave.
- **Scope:** five doors (eventbus, `on event`, interactions + `on key`, controllers, host code) plus locales and the
  canvas. Library imports and the `extensions` declaration itself are Chapter 05's subjects; this chapter calls the
  host operation and runs the host renderer.
- **Effect-pane fidelity:** Beats 3, 7, 8, 9 and 10 are real (the ping round-trip, the LabelController with the live
  language switch, the host clock stamped on a click, the orbit canvas and its pinned label); Beats 4, 5 and 11 point at the chapter's
  and the hub's own lines; the panels of Beats 1, 2, 4, 5 and 6 are illustrative, revealed by `demo`.
- **The canvas attaches in `init`, not in `on enter`:** a `CanvasController` attached per visit would create a new
  canvas on every entry, loop and backward seek; `init` runs once, at `engine.init()`. The tour uses no shader (a
  2D renderer needs none; shaders as templates are shown by `examples/canvas-globe`).
- **The language goes back to en-US on leave**, so the hub and the other chapters never inherit Dutch.
- **Timeline name / uri:** `"Engine Reach"` (the string name is the `navigate` uri). Hub card label: "Engine Reach".

## 5. Files

```
examples/eligian-tour/
├── tour.eligian    # renderer Orbit in extensions and the init block (CanvasController, PinnedLabelController);
│                   #   ch5BroadcastPing, ch5OnPing, ch5Stamp, ch5Dutch, ch5English, the "Engine Reach" timeline
│                   #   (on enter / on leave per §1, beats 1–11); hub card #card-ch5 + key 6 (and their removals
│                   #   in hubUnwire)
├── layout.html     # #ch5: chrome, eleven code blocks, eight effect panels (+ the done card), ten callout chips;
│                   #   eleven controller chips with data-controller; #c5-fx-canvas > #c5-fx-orbit > #c5-fx-pin
├── tour.css        # anchors (#c5-tok-*), fallback rows 1–10, .keycap, the #c5-fx-label layout, .ping-btn,
│                   #   the #c5-fx-orbit size and the #c5-fx-pin label
├── locales.json    # en-US / nl-NL: hub.title, hub.tagline, tour.greeting
└── host.js         # the host module: operations.stampTime (beat 8), functions.shout, renderers.Orbit (beats 9–10)
```

`presentation.eligian` is unchanged.

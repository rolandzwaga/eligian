# Storyboard — Chapter 1: Timeline & Time

> The first chapter, and the one that set the **annotated code walkthrough** format the others follow.
> Teaches: the `timeline` declaration, providers (`raf` / `video` / `audio` / `scroll` / `custom`) and the header options `loop` / `duration`, `at` timed events with `start .. end` and `start for duration` ranges, time units, time arithmetic, relative time, time constants (`const beat = 6s`, `@beat`) and event labels (`as open`, `open.end`), the `target` clause with an optional end block, and the timeline lifecycle blocks (`on enter` / `on leave`).
> **Self-demonstration:** this chapter *is* a `timeline` of labelled `at` events timed with a time constant: the beat that teaches labels starts at `+0s`, the `target` beat really lights a box and its end block unlights it, and the recap shows this timeline's own header and lifecycle blocks.

---

## 0. Stage layout (shared across all chapters)

Authored once in `layout.html`, styled in `tour.css`. The walkthrough machinery lives here; chapters just drive it.

```
┌───────────────────────────────────────────────────────────┐
│  ← Hub   progress rail (8 dots, current = accent)  01 · …  │  header.chrome
├──────────────────────────────┬────────────────────────────┤
│                              │                            │
│   section.code-pane          │   section.effect-pane      │
│   pre-tokenized <span>s      │   live result of the       │
│   per line; spotlight via    │   snippet being explained  │
│   .spot                      │   (div.fx panels)          │
│                              │                            │
├──────────────────────────────┴────────────────────────────┤
│  #narration — one-line subtitle, fades per beat            │
│  #progress  — fill driven by the ProgressbarController     │
│  div.callout-layer — anchored arrow+label chips            │
└───────────────────────────────────────────────────────────┘
```

**Key authoring decision:** code is **pre-tokenized HTML** in `layout.html`, e.g.
`<span class="tok kw" id="tok-timeline">timeline</span> <span class="tok str" id="tok-name">"Tour"</span> …`.
Every token is a `span.tok` with a kind class (`kw`, `str`, `num`, `op`, `fn`, `com`); a token a beat spotlights gets an
id (Chapter 1 keeps its unprefixed ids `#tok-timeline`, `#tok-raf`, `#tok-at`, `#tok-plus` and adds `#c1-tok-…` ones).
The walkthrough toggles `.spot` on one token and `.show` on its callout chip; there is no runtime tokenizer. The
"typing" reveal is a CSS clip sweep triggered by `addClass("typing")`.

**Ids and classes:** ids come from `layout.html`, classes from `tour.css`; both are checked, also through action
parameters (spec 056): `spotlight("#tok-timelin")` reports `Unknown CSS ID in selector: 'tok-timelin'. Did you mean: tok-timeline?`
although `spotlight` is an action.

**View management:** each chapter owns one `section.view.chapter` (`#ch1`) and shows / hides it only through its
lifecycle blocks: `on enter [ enterChapter("#ch1") … ]` shows the view and the narration and attaches the
ProgressbarController to `#progress-fill`; `on leave [ leaveChapter("#ch1", "#c1-to-hub") ]` hides them, resets the
view (`resetChapter`: removes `.in`, `.typing`, `.active`, `.show`, `.spot`, `.lit`, `.muted` inside it) and removes
every controller `on enter` attached (three KeyboardControllers on `#stage`, the back button's listener, the
ProgressbarController). The engine runs the leaving timeline's `on leave`, then the entering one's `on enter`.

**The way in and out (every chapter):** each timeline starts with a `route` at 0s, so it has a name to navigate to and
an address (`#/timeline-and-time`). The hub's cards name their routes in `layout.html` (`#card-ch1` has
`data-route="timeline-and-time"`) and are one menu: `with "#hub-cards" { addController("NavigationController", true) }`
in the hub's `on enter`. The digit keys are `on key "1" navigate to route "timeline-and-time" play`; the hub has no
events, so it ends at once, and `true` and `play` are what start the chapter. The hub's `on leave` (`hubUnwire()`)
removes the menu's controller and the eight keys. The way back, `navigate to route "hub"`, adds a history entry like
every other navigation, so the browser's Back button works too.

### Shared presentation actions (`presentation.eligian` library)

| Action | Purpose | Desugars to (roughly) |
|---|---|---|
| `revealBlock(selector)` | fade a code block in and sweep it (endable: the end part hides it again) | selectElement + addClass("in") + addClass("typing") + scrollToElement · end: selectElement + removeClass("typing") + removeClass("in") |
| `spotlight(selector)` | highlight one token | selectElement + addClass("spot") |
| `clearSpots()` | clear every spotlight, hide the previous line and chip | `with ".tok" { removeClass("spot") }` + `with ".callout" { removeClass("show") }` + `with ".say" { removeClass("show") }` |
| `callout(chip)` | show a chip on a token | selectElement + addClass("show") |
| `narrate(line)` | show one line of the narration (`#c1-say-open`) | selectElement + addClass("show"): its CSS entry animation runs once when it appears |
| `demo(selector)` | run the effect in the effect pane (endable: the end part deactivates it) | selectElement + addClass("active") + scrollToElement (the CSS fades it in: `.fx.active`, `@starting-style`) · end: selectElement + removeClass("active") |
| `revealCard(selector)` | reveal one item (Chapter 4's stagger, Chapter 7's sub-steps; endable) | selectElement + addClass("in") · end: selectElement + removeClass("in") |
| `showView(selector)` / `hideView(selector)` | show / hide a top-level view | selectElement + addClass / removeClass("is-active") |
| `enterChapter(view)` | show the view + narration, attach the ProgressbarController | showView ×2 + selectElement("#progress-fill") + addController("ProgressbarController") |
| `resetChapter(view)` | undo every state class the beats added inside the view | `with view + " .in" { … }` … one `with` per state class |
| `replayChapter(view)` | reset, then seek to 0 | resetChapter + broadcastEvent([0], "timeline-seek-request") |
| `leaveChapter(view, back)` | hide, reset and unwire | hideView ×2 + resetChapter + one removeControllerFromElement per controller |

`callout` and `narrate` take a selector: every line and chip is an element of its own in `layout.html`, filled by a
LabelController that `labelChapter1()`–`labelChapter8()` attach in `init`. The texts are in `locales.json` under
`<chapter>.<beat>.say` and `.note`, in four languages; the storyboards quote the English ones. A language switch
changes all of them at once, also in the middle of a beat.

The progress bar has a handle on every chapter: `#scrubber` (an `<input type="range">` with a
`ScrubberController`, attached once in `init`) lies over the bar and turns a drag or an arrow key into a seek. A drag pauses the chapter and plays on when
let go, unless it was paused before. The reveals are open ranges, so dragging back shows what playing shows.

Every header ends with a play / pause button: `.play-toggle` (a `PlayToggleController`, attached once in
`init` to all eight). It does what `space` does, and shows what the engine does: pause, play, or play again at the end.

`revealBlock`, `demo` and `revealCard` are `endable action`s, called as **open ranges** (`at open.start.. revealBlock("#code-ch1")`):
a block comes in at its beat's start and stays until the chapter is left; a seek back before that start runs the
end part, which hides it again. So every position looks the same whether it is reached by playing, by a straight
seek or by a seek back from the end (`eligian smoke --determinism`). `narrate` needs no wait for the same
reason: a line animates in when it appears, whatever path led to it.

---

## 1. Segment beats

The beats play on the raf clock at the times below; `space` pauses and resumes, `r` replays the chapter
(`replayChapter`: reset the view, then seek to 0), `Esc` or `← Hub` go back to the hub. A beat = narration swap +
code block + spotlight + callout + effect panel. Times are fixed by a program-level time constant and event labels;
each beat's code block and effect come in through two open ranges after it, and the last beat is an open range too:

```eligian
const beat = 6s          // Chapter 1's basic beat (a time constant)
const long = @beat + 2s  // 8s

timeline "Timeline & Time" in "#stage" using raf duration recap.start + @long {
  route "timeline-and-time" at 0s label "Timeline & Time"

  on enter [
    enterChapter("#ch1")
    on click "#c1-to-hub" navigate to route "hub"
    on key "Escape" navigate to route "hub"
    on key "space" toggle
    on key "r" run replayChapter("#ch1")
  ]
  on leave [ leaveChapter("#ch1", "#c1-to-hub") ]

  at 0s for @beat as open [ … ]                      // beat 1
  at open.start.. revealBlock("#code-ch1")           // its code block and effect: open ranges
  at open.start.. demo("#fx-stage")
  at open.end for @beat as providers [ … ]           // beat 2
  at providers.start.. revealBlock("#c1-code-providers")
  at providers.start.. demo("#fx-providers")
  at providers.end for @long as ranges [ … ]         // beat 3 (each beat: its two reveals after it)
  at ranges.end for 7s as units [ … ]                // beat 4
  at units.end for @long as arith [ … ]              // beat 5
  at +0s for @long as constants [ … ]                // beat 6: relative, chains off beat 5
  at constants.end for 7s as targets target "#c1-target-box" [ addClass("lit") … ] [ removeClass("lit") ]   // beat 7
  at targets.end.. as recap [ … ] [ clearSpots() ]   // beat 8: open, the last line stays on screen
  at recap.start.. revealBlock("#code-full")
  at recap.start.. demo("#fx-endcard")
}
```

6 + 6 + 8 + 7 + 8 + 8 + 7 + 8 = **58 s**, the timeline's duration, which the ProgressbarController reads. Open ranges
and the lifecycle blocks do not count toward it, so the header states it: `duration recap.start + @long` (50 s + 8 s).
Beat 8 has no end of its own: its narration stays after the chapter ends, and its end block clears the spotlight
when the chapter is left or a seek goes back before 50 s. An open range is not "the previous event" either: beat 6's
`+0s` still chains off beat 5's end, not off beat 5's reveals.

### Beat 1 — open on the canvas (0–6 s, `as open`)

- **Narration:** "An Eligian presentation is one or more timelines. Here's the one you're watching."
- **Code** `#code-ch1`:
  ```eligian
  timeline "Tour" in "#stage" using raf {
    … events …
  }
  ```
- **Spot / callout:** `#tok-timeline`; `#cl-name` "its name — also what navigate and the engine's uri use".
- **Effect pane** `#fx-stage`: an empty framed stage labelled `#stage`.

### Beat 2 — providers and header options (6–12 s, `as providers`)

- **Narration:** "What advances the timeline? Its provider — and the header can loop it or fix its duration."
- **Code** `#c1-code-providers`:
  ```eligian
  timeline "Clip" in "#player" using video from "./clip.mp4" { … }
  timeline "Story" in "#stage" using scroll "#scroller" duration 120s { … }
  timeline "Ambient" in "#bg" using raf loop duration 30s { … }
  timeline "Remote" in "#stage" using custom { … }   // your own position source
  // scroll: the container must be in the layout or the CSS, and scroll
  ```
- **Spot / callout:** `#tok-raf` (in `#code-ch1`); `#cl-provider` "raf = animation clock · video / audio drive from media · scroll = the scroll position · custom".
- **Effect pane** `#fx-providers`: chips `raf` `video` `audio` `scroll` `custom`.
- **Note:** the last comment line is the scroll-container check: without `#scroller` in the layout or the CSS,
  `check` reports `Unknown scroll container '#scroller': it is not in the layout HTML or the imported CSS`
  (`unknown_scroll_container`); when no rule makes it scroll, it warns `scroll_container_not_scrollable`.

### Beat 3 — ranges (12–20 s, `as ranges`)

- **Narration:** "Inside a timeline, at schedules work over a time range: start to end, or start for a duration."
- **Code** `#code-at`:
  ```eligian
  at 0s..5s    revealHero()   // start .. end
  at 5s for 3s revealHero()   // start for duration
  ```
- **Spot / callout:** `#tok-at`; `#cl-range` "a time range: start .. end — or start for duration".
- **Effect pane** `#fx-hero`: the hero box.

### Beat 4 — units (20–27 s, `as units`)

- **Narration:** "Times take units. No unit means seconds — and in arithmetic a bare number is a factor."
- **Code** `#code-units`:
  ```eligian
  42      // 42 s (no unit = seconds)
  500ms
  2s
  1.5m
  0.5h
  2s * 3  // 6s
  ```
- **Callout:** block chip `#cl-units` "42 = 42s · 500ms · 2s · 1.5m · 0.5h".
- **Effect pane** `#fx-ruler`: ticks `ms` `s` `m` `h`.

### Beat 5 — arithmetic and relative time (27–35 s, `as arith`)

- **Narration:** "Ranges can compute — and chain off the previous event with a +."
- **Code** `#code-arith`:
  ```eligian
  at 5s + 2s .. 10s  doThing()
  at 10s / 2 for 1s  doThing()
  at +0s..+3s        doThing()   // relative to the previous event's end
  ```
- **Spot / callout:** `#tok-plus` (the `+` of `+0s`); `#cl-relative` "relative time — anchored to the previous event's end".
- **Effect pane** `#fx-chain`: two bars, the second starting where the first ends.

### Beat 6 — time constants and labels (35–43 s, `as constants`)

- **Narration:** "Name a time once with const, label an event with as, and later times refer to them. This chapter is timed exactly that way."
- **Code** `#c1-code-labels`:
  ```eligian
  const beat = 6s
  at 0s for @beat as open [ … ]
  at open.end for @beat as providers [ … ]
  at providers.end + 1s..providers.end + 3s [ … ]
  ```
- **Spot / callout:** `#c1-tok-label` (on `as open`); `#c1-cl-label` "@beat is a compile-time constant · open.end refers to an earlier event of this timeline".
- **Effect pane** `#c1-fx-labels`: two bars with chips `open` `providers`.
- **Self-demo:** the event itself is `at +0s for @long as constants`, and beat 2 is `at open.end for @beat as providers`.
  Only labels of earlier events can be referred to.

### Beat 7 — target (43–50 s, `as targets`) — REAL

- **Narration:** "target selects an element for a block's start and its end — and an inline end block is optional."
- **Code** `#c1-code-target`:
  ```eligian
  at 0s..5s target "#box" [ addClass("lit") ] [ removeClass("lit") ]
  at 5s for 2s [ selectElement("#box") addClass("spot") ]   // no end block
  ```
- **Spot / callout:** `#c1-tok-target`; `#c1-cl-target` "selectElement at the head of both blocks; nothing carries from start to end".
- **Effect pane** `#c1-fx-target` > `span#c1-target-box.fx-hero-box` (dark blue until lit).
- **Self-demo:** the beat is `at constants.end for 7s as targets target "#c1-target-box" [ addClass("lit") … ] [ removeClass("lit") ]`:
  the compiled start operations begin `selectElement("#c1-target-box")`, `addClass("lit")`, the end operations
  `selectElement("#c1-target-box")`, `removeClass("lit")`. The box lights at 43 s and unlights at 50 s. Beats 1–6
  have no end block (their reveals are the open ranges' endable actions); beat 8's end block is `[ clearSpots() ]`.

### Beat 8 — recap (50–58 s, `as recap`, an open range)

- **Narration:** "That whole chapter? One timeline: on enter shows it, on leave cleans up, neither counts toward its 58 seconds, and its beats are timed with a constant and labels. Hub, space pauses, r replays."
- **Code** `#code-full`, this timeline's real header, its first beat with an open reveal, and its last beat:
  ```eligian
  const beat = 6s
  const long = @beat + 2s
  timeline "Timeline & Time" in "#stage" using raf duration recap.start + @long {
    on enter [ enterChapter("#ch1") … on key "r" run replayChapter("#ch1") ]
    on leave [ leaveChapter("#ch1", "#c1-to-hub") ]   // on navigate or stop, not when the content ends
    at 0s for @beat as open [ … ]
    at open.start.. revealBlock("#code-ch1")   // open: stays until the chapter is left
    …
    at targets.end.. as recap [ … ] [ clearSpots() ]
  }
  ```
- **Spot / callout:** `#c1-tok-enter` (on `on enter`); `#c1-cl-lifecycle` "one open-ended action { start: 0 }, not counted in the duration · on leave runs on navigate / stop, not when the content ends".
- **Effect pane** `#fx-endcard`: "Chapter 1 ✓".

---

## 2. Acceptance

1. `pnpm run check:examples` (`--max-warnings 0`), `pnpm run smoke:examples` and `pnpm run fmt:examples` pass;
   `smoke` reports `timeline 'Timeline & Time': 9 positions ok` (the boundaries 0, 6, 12, 20, 27, 35, 43 and 50 s,
   and the end, 58 s; the open ranges start on beat boundaries and add none). `eligian smoke --determinism` passes:
   every position looks the same reached by playing, by a straight seek, or by a seek back from the end.
2. The chapter is timed with `const beat` / `const long` and labels; the compiled timeline's duration is 58 s
   (`duration recap.start + @long`).
3. The `target` beat lights the box at 43 s and unlights it at 50 s (browser).
4. Every displayed snippet passes `eligian check` when pasted into a scratch program (the `…` elisions filled in;
   `#player`, `#scroller` (scrollable), `#bg`, `#box`, `#hero` present in the scratch layout).
5. Leaving and re-entering, or pressing `r`, starts the chapter like the first visit (all blocks hidden again,
   the box dark blue).

## 3. Verification notes and resolved decisions

- **Advance mode:** the beats play on the raf clock; `space` toggles, `r` replays, `Esc` / `← Hub` leave. Replay is
  `on key "r" run replayChapter("#ch1")`: reset the view (`resetChapter`), then seek to 0. A seek only ends the
  actions that no longer cover the position and starts those that do; with the reveals as open ranges whose end
  parts undo them, that alone now lands on the same page (what `smoke --determinism` checks), and the reset is the
  same one `on leave` runs.
- **Open ranges:** each beat's `revealBlock` / `demo` is an open range at the beat's start
  (`at open.start.. revealBlock("#code-ch1")`), not a call inside the beat, and beat 8 is one too
  (`at targets.end.. as recap [ … ] [ clearSpots() ]`). Neither counts toward the duration, so the header states it.
- **Reveal style:** CSS clip sweep triggered by `addClass("typing")`; no per-character sub-timeline.
- **Effect-pane fidelity:** beat 7 is a real effect of its own code (the `target` block); the other panels are
  illustrative graphics revealed by `demo`.
- **Verified with the CLI:** the four provider headers, both range forms, the units (`42` → 42 s, `1.5m` → 90 s,
  `0.5h` → 1800 s, `2s * 3` → 6 s), the arithmetic ranges (`5s + 2s .. 10s` → 7–10 s, `10s / 2 for 1s` → 5–6 s,
  `+0s..+3s` after it → 6–9 s), the labels snippet (`providers.end + 1s..providers.end + 3s` → 13–15 s), both
  `target` lines, and the recap snippet (its `…` filled in with beats 2–7) all check clean.
- **House rule:** `const` lives in actions or at program level (here: `beat`, `long`), never in a timeline block.

## 4. Files

```
examples/eligian-tour/
├── tour.eligian           # const beat / long + the "Timeline & Time" timeline; the hub's menu and key 1
├── presentation.eligian   # shared library (revealBlock … leaveChapter)
├── layout.html            # #ch1: chrome, code blocks, effect panels, callout chips; #card-ch1 (data-route)
└── tour.css               # theme, anchors, fallback rows, #c1-target-box
```

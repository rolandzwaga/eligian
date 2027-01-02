---
id: map-timeline-and-providers
title: "Timelines and providers"
kind: mapping
use_cases:
  - "declare a timeline"
  - "mark, a named moment or position to seek to"
see:
  - "decisions"
  - "runtime-scheduling"
card: "timeline … using <provider>: ranges, marks (named moments), on enter / on leave, entry timeline."
---

## The declaration

```
timeline "<name>" in "<container selector>" using <provider> ["<scroll selector>"]
  [step <time>] [from "<media path>"] [loop] [duration <time>] { ... }
```

The options come in this order. `<container selector>` is the element the timeline's content
lives in; it must exist in the layout.

| Provider | Eligius `type` | Engine `uri` | Notes |
| --- | --- | --- | --- |
| `raf` | `animation` | the name | clock-driven; the default choice |
| `video` | `mediaplayer` | the `from` path | `from` is required |
| `audio` | `mediaplayer` | the `from` path | also plays through a `<video>` element |
| `scroll` | `animation` | the name unless `from` is given | scroll progress of the element drives the position; `duration` is required |
| `keyboard` | `animation` | the name unless `from` is given | the arrow keys move the position by `step` (1 s without it); a `KeyboardStepSource` with `wrapNavigation` = `loop`, and the timeline's routes as `markers` when there are two or more |
| `custom` | `animation` | the name unless `from` is given | accepted, compiled like `raf`; see `not-eligian` |

The `uri` matters for navigation: `navigate "<name>"` broadcasts the target timeline's uri, so
a media timeline is reached through its `from` path. The compiler fills this in for you.

## Events become timeline actions

- `at 2s..5s [ start ] [ end ]` (or `at 2s for 3s`) becomes a timeline action with
  `duration: { start: 2, end: 5 }`; the start list runs when the position enters the range, the
  end list when it leaves.
- `at +1s for 2s` starts one second after the previous event ends.
- `at ... as intro` labels an event: later times may use `intro.start` / `intro.end`; `intro` alone is its start.
- `sequence { ... }` and `stagger ...` expand to plain ranges.
- Times are seconds. A plain number for `wait` / `animate` is milliseconds; write a time with a unit
  (`wait(0.5s)`, `animate({ opacity: 1 }, @beat)`) and the compiler converts it.
- Without `duration`, the timeline lasts until the end of its last event.

## Marks: name a moment, seek to it by name

`mark <name> at <time>` in the timeline body gives a position a name. Write the name wherever a
time goes, instead of repeating a number of seconds: `seek <name>`, `navigate "Hub" at <name>`,
`at <name> + 2s..`.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Story" in "#stage" using raf {
  on enter [ on click "#next" seek details ]
  on leave [ with "#next" { removeControllerFromElement("DOMEventListenerController") } ]
  at 0s..4s as intro target "#title" [ addClass("visible") ] [ removeClass("visible") ]
  at 4s..9s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
  mark details at intro.end + 1s
}
```

Read the output: the seek goes to 5, and the mark itself left nothing in the configuration. It is
no event: it does not count in the duration, and a relative time after it still counts from the
event before it. An event or a mark may only use names above it; `seek`, `navigate` and `route`
may use any. A mark outside its timeline is `mark-time-out-of-range`.

## Notes for the speaker

`note "<text>" at <time>` in the timeline body is what a presenter reads in the speaker view, from
that time to the next note of the timeline (`\n` starts a new line):

```eligian fragment
note "Ask who has used it" at 0s
note "Wait for the laugh" at details
```

A note is not in the compiled configuration, so the audience never gets it. `eligian dev` serves the
speaker view at `/speaker`: the notes, the time, and the stops (every route and mark) to jump to,
with Next, Back and Play, which control the presentation in the other window. `eligian <file>
--bundle --speaker` writes it as `speaker.html`, with the notes readable in it. So for a presenter:
a `route` or `mark` at every moment they go to, and a `note` for what they say there.

## on enter / on leave

`on enter [ ... ]` runs when the timeline becomes active (the first timeline at start, any other
when navigated to); `on leave [ ... ]` runs when it is left by a navigation, a stop or engine
teardown, **not** when its content ends. Together they compile to one timeline action named
`timeline-lifecycle` with `duration: { start: 0 }` and no end. It does not count towards the
duration: a timeline with only lifecycle blocks has duration 0 and waits for interactions.
Show the timeline's view in `on enter`, attach its listeners there, and undo both in `on leave`.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Hub" in "#stage" using raf {
  on enter [
    selectElement("#panel")
    addClass("visible")
  ]
  on leave [
    selectElement("#panel")
    removeClass("visible")
  ]
  at 0s..2s target "#title" [ addClass("visible") ] [ removeClass("visible") ]
  at +1s for 2s target "#box" [ addClass("active") ] [ removeClass("active") ]
}

timeline "Film" in "#stage" using video from "./media/intro.mp4" {
  at 0s..4s target "#title" [ addClass("highlight") ] [ removeClass("highlight") ]
}
```

Read the output: `Hub` is keyed by its name with `type: animation` and duration 5 (the
lifecycle action is not counted; `+1s` put the second range at 3..5). The video timeline is
keyed by `./media/intro.mp4` with `type: mediaplayer`.

## Open ranges

`at <start>.. [ start ] [ end ]`, with nothing after the `..`, keeps an event active from its
start until the timeline is left: a timeline action with `duration: { start }` and no end, like
the lifecycle action. Eligius runs the start list when the position (or a seek) reaches the
start, and the end list when the timeline is left or a seek goes back before the start. Use it
for a reveal that should stay for the rest of the timeline: undo the reveal in the end list, and
every seek gives the same page as playing there. An open range:

- is not counted in the duration: state `duration` in the header when one starts after the last
  closed event (`event-starts-after-timeline`);
- is not "the previous event": `at +1s …` after it counts from the last closed event;
- may be labeled; `keep.start` works, `keep.end` is an error;
- works in every `at` form (`at 5s.. fadeIn("#box")`, `target`, `+2s..`, `@beat..`).

A stagger anchored with `at` can be open too, `..` instead of `for <duration>`: every item
starts a delay later and none ends.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Steps" in "#stage" using raf duration 5s {
  at 0s..2s as intro target "#title" [ addClass("visible") ] [ removeClass("visible") ]
  at intro.start + 1s.. target "#panel" [ addClass("visible") ] [ removeClass("visible") ]
  stagger 500ms ["#box", "#next"] at intro.end.. [
    selectElement(@@item)
    addClass("active")
  ] [
    selectElement(@@item)
    removeClass("active")
  ]
}
```

Read the output: the duration is the header's 5 (without it 2: only `intro` counts, and the
second item would never start); the open range is
`{ "start": 1 }` and the two stagger items `{ "start": 2 }` and `{ "start": 2.5 }`, none with an `end`.

## Media timelines

- Eligius creates the `<video>` element inside the container itself, with `controls` and
  `autoplay` off; there are no native controls, so playback is driven by the timeline,
  interactions (`on click "#play" play`) or key listeners.
- Only files the browser can play directly; there is no HLS or DASH.
- Browsers may refuse to start media without a user gesture (`NotAllowedError`), and the
  bundled runtime starts the engine on page load. A media-first presentation therefore opens on
  a `raf` hub with a Start button that navigates to the media timeline.
- Several timelines may share one container; the first declared timeline is the entry
  timeline.

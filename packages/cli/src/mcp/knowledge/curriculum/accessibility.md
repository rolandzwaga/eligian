---
id: accessibility
title: "Accessibility"
kind: workflow
use_cases:
  - "focus, captions, reduced motion"
see:
  - "interview"
  - "layout-html"
  - "css-conventions"
  - "verification-ladder"
card: "One pattern per situation: view change, control, pause, captions, motion, canvas; then the check by hand."
---

# Accessibility

WCAG 2.2 AA is the starting point of every presentation (`X1` of the brief), not an extra at the end. Each situation below has one pattern. Write it the first time you write the view, and `eligian_check` and `eligian_verify` have little to report. The probes use the shared probe layout, in which `#title` is `<h1 id="title" tabindex="-1">`.

## A view change

Somebody who sees the page sees that a view opened. Somebody who hears it notices nothing: the button they used is gone, and the Tab key starts again at the top of the page. So `on enter` puts the focus on the heading of the view, which a screen reader then reads, and announces what the heading does not say.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Chapter 2" in "#stage" using raf {
  on enter [
    selectElement("#panel")
    addClass("active")
    selectElement("#title")
    setFocus()
    announceToScreenReader("Chapter 2 of 3")
  ]
  on leave [
    selectElement("#panel")
    removeClass("active")
  ]
  at 0s..4s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

- The heading has `tabindex="-1"`: an operation can focus it, the Tab key skips it.
- Show the view first, then focus. An element that is still hidden cannot take the focus, so the heading is part of the view and not a beat. When the heading has to be a beat, focus the section: `<section id="panel" tabindex="-1" aria-labelledby="title">`.
- `on enter` runs when the view opens and not on a seek within it, so the focus stays with who is moving a slider. In a timed event, playing moves the focus and a seek does not; that is for a beat that waits for an answer, not for every beat.
- One announcement per view: a second one in the same block replaces the first. Its text is not translated, so in a presentation in several languages leave it out: the heading, with its `LabelController`, says where you are.
- When views follow each other by themselves, only announce, with the name of the view: `announceToScreenReader("Save, screen 2 of 3")`. Moving the focus would take somebody off the pause button they were about to press.

## A beat

Hidden until its time with `opacity: 0` and `visibility: hidden`, shown with `visibility: inherit` (`css-conventions`). With `opacity` alone, a screen reader reads every beat before its time and the Tab key reaches its buttons.

A beat that appears is not read aloud by itself; people find it when they read on. Announce it when it is the point of the moment, with the text on the screen.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

timeline "Result" in "#stage" using raf {
  at 2s..6s target "#box" [
    addClass("visible")
    announceToScreenReader("The tortoise wins by two metres")
  ] [
    removeClass("visible")
  ]
}
```

What a colour, a place or a movement says is also in the text: "the red line" is "the red line, 2024".

## A control

A `<button>` for what does something, an `<a href>` for what goes somewhere, an `<input type="range">` for a slider. They work with Tab and Enter and say what they are; an `on click` on a `<div>` does neither (`a11y-click-target-not-operable`). An icon needs an `aria-label` (`a11y-control-without-name`). A key is an addition to a button, never the only way.

## A pause control

Whoever reads slowly, or listens, needs to stop the clock. Everything that moves or changes by itself for more than five seconds has a pause button, in reach from the first view on.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#next" { addController("PlayToggleController") }
]

timeline "Story" in "#stage" using raf {
  on enter [ on key "space" toggle ]
  on leave [
    selectElement("#stage")
    removeControllerFromElement("KeyboardController")
  ]
  at 0s..8s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

For a view that goes to the next one by itself, a Next button is better still: then nobody is hurried.

## Captions

Speech in a video or a recording has captions, and so has a sound that means something ("[bell rings]"). They follow the media, in the language of the page.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#next" { addController("CaptionsToggleController") }
]

timeline "Film" in "#stage" using video from "./media/intro.mp4" {
  captions {
    "en-US" "./media/intro.en.vtt"
    "nl-NL" "./media/intro.nl.vtt"
  }
  at 0s..5s target "#box" [ addClass("visible") ] [ removeClass("visible") ]
}
```

- A WebVTT file per language, next to the video. It starts with the line `WEBVTT`, then per caption its times and its text:

  ```
  WEBVTT

  00:01.000 --> 00:04.000
  Welcome to the workshop.

  00:05.000 --> 00:08.000
  [bell rings]
  ```

- The browser draws them over the video, in the current language, and keeps them out of the way of a screen reader. An SRT file does not work (`captions-not-webvtt`).
- They are hidden until the visitor asks for them, so there is a button with a `CaptionsToggleController`. When most people watch with the sound off, start with them on: `captions shown { ... }`.
- For a look of your own, or a text that follows a `raf` timeline: a `SubtitlesController`.

What the video only shows (a name on a sign, a step without words) belongs in a caption or in the text beside it. Audio alone needs a transcript on the page. The words come from the user: ask for them, never make them up.

## Motion

For who asked for less motion, take away what moves, grows or turns, and keep the fade: `@media (prefers-reduced-motion: reduce) { .beat { transform: none; } }`, after the rules it changes (`css-conventions`). Every view must still show all it has to say.

`tween`, `animate` and the choreographies follow the same setting by themselves: a step that moves something jumps to its end when it starts, fades and colours still play, and every time stays the same. For motion that is the content, such as a route drawn on a map, `keepMotion: true` keeps it. A host module asks `services.prefersReducedMotion()`; a choreography gets `reducedMotion` in its context. `animateParameter`, a Lottie animation and a video keep moving. Nothing flashes more than three times a second.

## A canvas or a chart

To a screen reader a drawing is nothing. Give its element a role and a name, and put what it shows in text beside it: the numbers of the chart as a table or a sentence. When the drawing changes, so does the text.

```eligian probe
styles "./probe.css"
layout "./probe-layout.html"

init [
  with "#panel" { setElementAttributes({ role: "img", "aria-label": "Visitors per year, as bars" }) }
]

timeline "Visitors" in "#stage" using raf {
  at 0s..4s target "#title" [ setElementContent("2024: 1,200 visitors") ] [ setElementContent("") ]
  at 4s..8s target "#title" [ setElementContent("2025: 3,400 visitors") ] [ setElementContent("") ]
}
```

A drawing that is only decoration gets `aria-hidden="true"`, as an image gets `alt=""`. In the layout, write these attributes in the HTML.

## Colour

4.5:1 between text and what is behind it, 3:1 for text from 24 px and for the edge of a button. Text over a photo or a video gets a plate of one colour. Never colour alone.

## By hand

A clean `eligian_verify` says that nothing was found, not that it works for everybody. Before you say it is done, tell the user to try this, and what you could not check:

1. **The keyboard alone.** Start, pause, go to every view and back with Tab, Enter, Space and the arrow keys. Is it always clear where you are?
2. **A screen reader** (VoiceOver on a Mac, NVDA or Narrator on Windows). Does each view say where you are, and does the story make sense without the picture?
3. **Reduced motion** on in the system settings. Is anything missing?
4. **The sound off.** Is everything that is said also there to read?
5. **Zoom at 200 %.** Is any text cut off?

see: interview, layout-html, css-conventions, verification-ladder

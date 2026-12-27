---
id: render-video
title: "Render a video"
kind: workflow
use_cases:
  - "export a presentation to mp4"
  - "make a video of a presentation"
see:
  - "verification-ladder"
  - "css-conventions"
  - "provider-choice"
card: "eligian render: an MP4 of the presentation, and CSS for it."
---

# Render a video

`npx eligian render main.eligian` writes `main.mp4`: the presentation as a video file, for a place that takes a video and not a web page. There is no MCP tool for it: run the command in a terminal, when the user asks for a video. It needs an installed Chrome or Edge, and takes one to three times the length of the video, so run it in the background or with a long time limit. Climb the verification ladder first: a runtime error ends the render.

## What can be rendered

A video has no viewer. So a timeline has to move by itself: `using raf`, `using video` or `using audio`. One that is `using scroll` or `using keyboard` is refused, and so is a menu that waits for a click. Of a program with a hub, render a chapter:

```sh
npx eligian render main.eligian --route chapter-1 -o chapter-1.mp4
npx eligian render main.eligian --timeline "Chapter 2" -o chapter-2.mp4
```

One video shows one timeline, from `--from` to `--to` (in seconds), or from a route to the end.

## Options

- `--size 1920x1080` and `--fps 30` are the defaults. For a quick look: `--size 960x540 --fps 10 --from 5 --to 8`.
- `--language fr` renders another language of the `languages` block.
- `--no-sound` leaves the sound out. Otherwise every `<audio>` and `<video>` that plays is heard; sound made with Web Audio is not.
- `--force` replaces an existing file. The default name is that of the program, so `race.eligian` writes `race.mp4`: give `-o` when the presentation itself plays a file with that name.

## Player controls

A progress bar is hidden, with the play button and the time beside it: `input type="range"`, `progress`, the roles `progressbar` and `slider`, and the element of a `ProgressbarController`. `--keep-controls` leaves them in, `--hide "<selector>"` hides more.

What else only makes sense for a viewer, the stylesheet says. During a render `<html>` has the attribute `data-eligian-render`; an element with `data-eligian-keep` in the layout is never hidden:

```css
/* a button that nobody can click */
[data-eligian-render] #back-to-hub { display: none; }
/* the room that was for the player */
[data-eligian-render] #stage { bottom: 0; }
```

see: verification-ladder, css-conventions, provider-choice

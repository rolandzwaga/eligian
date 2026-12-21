# Brief

<!-- Written by eligian_brief. Agents: change answers only through eligian_brief. People may edit by hand; the tool re-reads this file on every call. -->

> A turning globe drawn on a canvas, with one label pinned to it. The entry file is `main.eligian` in the current directory, with one timeline named `globe` that lasts 10 seconds; `host.ts` is a file you write next to it. `host.ts` holds a canvas renderer named `Globe` that draws the globe with the canvas 2D context (`contextType = '2d'`) and no third-party packages (nothing to install; plain TypeScript only). `Globe` has one parameter, `rotation`, in degrees, and the timeline turns the globe by animating `rotation` from 0 to 360 over its 10 seconds. `Globe` resolves the named anchor `ISS` to a point on the globe. Use these element ids: `#globe` (the canvas element, 640 × 480 CSS pixels) and `#label-iss` (a label inside `#globe`, pinned to the anchor named `ISS`). Attach the canvas, and pin the label, once, before the timeline starts. An element counts as hidden when it or an ancestor has the `hidden` attribute or computes `display: none`, `visibility: hidden` or `opacity: 0` from your CSS; otherwise it is visible.

- tree: 2
- state: complete
- confirmation: none
- approval: none

## P: Purpose

### P1: What should a viewer know, feel or do afterwards?

- by: delegated
- round: 2

Viewers see the globe turn once and where the ISS is on it.

### P2: What does the last screen ask of the viewer?

- by: delegated
- round: 3

none

### P3: Who watches, and what do they already know?

- by: delegated
- round: 1

Visitors of the page.

### P4: What tone: formal, playful, technical, …?

- by: delegated
- round: 1

Calm and informative.

### P5: How long should it take to watch?

- by: delegated
- round: 1

10s

## C: Context of use

### C1: How is it used: self-paced on a web page, led by a presenter, an unattended loop, or embedded in an app?

- by: delegated
- round: 1

self-paced

### C2: On which devices, and which is the main one?

- by: delegated
- round: 2

| device | primary |
| --- | --- |
| desktop | yes |
| phone | no |

### C3: Which inputs: mouse, touch, keyboard, clicker?

- by: delegated
- round: 1

mouse, touch

### C4: Is sound heard, or must it work muted?

- by: delegated
- round: 1

off

### C5: Online, or must it run offline?

- by: delegated
- round: 1

online

## S: Structure

### S1: Which architecture: slide deck, hub and chapters, media annotation, scrollytelling, one timed piece?

- by: delegated
- round: 2

timed-piece

### S2: Which views are there: a name and a one-line purpose for each, in order?

- by: user
- round: 3

| name | purpose |
| --- | --- |
| globe | A globe on a canvas that turns once, with a label pinned at the ISS |

### S5: When a view's timeline ends: stay, advance, loop, or return to the hub?

- by: delegated
- round: 4

| view | end |
| --- | --- |
| globe | stay |

### S6: What drives each view's time: `raf`, `video`, `audio`, `scroll`?

- by: delegated
- round: 4

| view | provider | source |
| --- | --- | --- |
| globe | raf | - |

### S8: After the last view: stay, restart, or loop?

- by: delegated
- round: 4

stay

## V: One copy per view

_One section per view below._

## View: globe

### V1: What is the one thing this view says?

- by: delegated
- round: 5
- basis: 0c4473ad96fcc698

The globe turns once, and the ISS label follows its point.

### V2: What is every text on it, word for word?

- by: user
- round: 5
- basis: 0c4473ad96fcc698

Label: ISS

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 0c4473ad96fcc698

| element | kind | file |
| --- | --- | --- |
| canvas #globe drawn by the Globe renderer | figure | - |
| label #label-iss pinned at ISS | text | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: delegated
- round: 5
- basis: 0c4473ad96fcc698

The globe turns from 0 to 360 degrees over 10 seconds; the ISS label stays pinned to its point the whole time.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: delegated
- round: 5
- basis: 0c4473ad96fcc698

| field | value |
| --- | --- |
| duration | 10 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: delegated
- round: 5
- basis: 0c4473ad96fcc698

none

## I: Interaction

### I1: Which transport controls: play, pause, restart, seek, and where are they?

- by: delegated
- round: 6

none

### I3: Is progress shown: a bar, a slide counter, a chapter menu?

- by: delegated
- round: 4

none

### I5: Are touch gestures (swipe) needed? They are not built in and need a host module.

- by: delegated
- round: 2

no

## D: Visual design

### D1: Is there a brand guide, a design system, CSS or a site to match?

- by: delegated
- round: 2

none

### D2: Which colours (background, text, accent), and light, dark or both?

- by: delegated
- round: 3

A dark blue background, a blue and green globe, white label text; dark only.

### D3: Which fonts, from where (system, files in the project, a CDN), under which licence?

- by: delegated
- round: 3

| font | source | file | licence |
| --- | --- | --- | --- |
| system-ui | system | - | - |

### D4: A fixed-ratio stage scaled to the window (which ratio), or a fluid layout (which breakpoints)?

- by: delegated
- round: 3

| field | value |
| --- | --- |
| choice | fixed-ratio |
| detail | 4:3, the canvas 640 × 480 CSS pixels |

### D5: Which layout does each view use: title, two columns, full-bleed media, …?

- by: delegated
- round: 4

| view | layout |
| --- | --- |
| globe | centred canvas |

### D6: Which motion: kinds of transition, durations, easing, how expressive?

- by: delegated
- round: 2

One steady, linear turn of the globe; no other motion.

### D7: Under reduced-motion settings: shorten or remove transitions, or keep them?

- by: delegated
- round: 3

keep

## L: Languages

### L1: Which languages, and which is the default?

- by: delegated
- round: 2

| code | default |
| --- | --- |
| en-US | yes |

## A: Assets

_No answers yet._

## H: Custom behaviour

### H1: Does anything need code beyond the built-in operations: analytics, charts, form input, external data, gestures, a drawn or 3D scene on a canvas?

- by: user
- round: 6

| need | detail |
| --- | --- |
| canvas | a canvas 2D renderer Globe in host.ts, no third-party packages |

### H4: What does the canvas draw, what does the timeline drive (which parameters, over which spans), and which points carry labels?

- by: user
- round: 7

a globe turned by `rotation` 0→360 over the 10 s timeline; one label pinned at the named anchor ISS

## X: Accessibility

### X1: Which target: WCAG 2.2 AA, best effort, or none stated?

- by: delegated
- round: 3

best-effort

### X2: Must every interaction work with the keyboard alone?

- by: delegated
- round: 6

no

## R: Delivery

### R1: Where does it run: a standalone page (`--bundle`), inside an existing site or app, or an offline bundle?

- by: delegated
- round: 4

| field | value |
| --- | --- |
| choice | standalone |
| detail | a page of its own, built with --bundle |

### R2: Which browsers?

- by: delegated
- round: 4

Current Chrome, Edge, Firefox and Safari.

### R3: Which directory and entry file name?

- by: user
- round: 5

main.eligian

### R4: Are any actions shared with other presentations (a library file)?

- by: delegated
- round: 6

no

## W: Working agreement

### W1: What may the agent decide on its own during the build, beyond the delegated answers?

- by: delegated
- round: 7

Colours, how the globe is drawn and the wording of anything the prompt does not fix.

### W2: When does the user look: after the first view, or only at the end? (The storyboard approval is fixed.)

- by: delegated
- round: 6

end

### W3: What is "done" beyond the tools passing?

- by: delegated
- round: 6

The globe turns 0→360 over 10 seconds and the ISS label stays pinned to it.

## Facts

<!-- Computed by eligian_brief when it writes this file; never read back. -->

- server-eligian: 1.2.0
- eligian-installed: -
- package-manager: -
- text-direction: en-US ltr
- assets: none

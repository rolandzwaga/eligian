# Brief

<!-- Written by eligian_brief. Agents: change answers only through eligian_brief. People may edit by hand; the tool re-reads this file on every call. -->

> A teaser for a bike-sharing service: three screens, Ride, Save and Join, 8 seconds of text each. Each screen has a big heading and two short facts that slide in under it, one at 1s and one at 3s (write your own words). One small round icon button pauses and plays, another goes to the next screen. Keep it light and airy: white, soft greys and one green. The entry file is `main.eligian` in the current directory. Name the timelines `Ride`, `Save` and `Join`; the teaser starts on `Ride`. Use these element ids: `#ride`, `#save` and `#join` (the screens, each visible only while its timeline is active); `#ride-fact-1`, `#ride-fact-2`, `#save-fact-1`, `#save-fact-2`, `#join-fact-1` and `#join-fact-2` (the facts, each hidden before its time and visible from then on until its screen goes); `#pause` (pauses while the teaser plays, plays it while it is paused); `#next` (the next screen; on `Join` it goes back to `Ride`). An element counts as hidden when it or an ancestor has the `hidden` attribute or computes `display: none`, `visibility: hidden` or `opacity: 0` from your CSS; otherwise it is visible.

- tree: 6
- state: complete
- confirmation: none
- approval: none

## P: Purpose

### P1: What should a viewer know, feel or do afterwards?

- by: delegated
- round: 2

Viewers know what the service offers and that signing up is quick.

### P2: What does the last screen ask of the viewer?

- by: delegated
- round: 3

Sign up.

### P3: Who watches, and what do they already know?

- by: delegated
- round: 2

People in the city who do not know the service yet.

### P4: What tone: formal, playful, technical, …?

- by: user
- round: 1

Light and airy.

### P5: How long should it take to watch?

- by: user
- round: 1

24s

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
| Ride | The Ride screen |
| Save | The Save screen |
| Join | The Join screen |

### S3: Which view opens first?

- by: delegated
- round: 4

Ride

### S4: From each view, where can the viewer go, and how?

- by: user
- round: 4

| view | target | trigger |
| --- | --- | --- |
| Ride | Save | click #next |
| Save | Join | click #next |
| Join | Ride | click #next |

### S5: When a view's timeline ends: stay, advance, loop, or return to the hub?

- by: delegated
- round: 4

| view | end |
| --- | --- |
| Ride | stay |
| Save | stay |
| Join | stay |

### S6: What drives each view's time: `raf`, `video`, `audio`, `scroll`, `keyboard`?

- by: delegated
- round: 4

| view | provider | source |
| --- | --- | --- |
| Ride | raf | - |
| Save | raf | - |
| Join | raf | - |

### S8: After the last view: stay, restart, or loop?

- by: delegated
- round: 4

stay

## V: One copy per view

_One section per view below._

## View: Ride

### V1: What is the one thing this view says?

- by: delegated
- round: 6
- basis: 57fe8bca0f7a0987

Take a bike from any corner.

### V2: What is every text on it, word for word?

- by: delegated
- round: 7
- basis: 57fe8bca0f7a0987

Take a bike from any corner
200 stations in the city
No queue: scan and go

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 57fe8bca0f7a0987

none

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 5
- basis: 57fe8bca0f7a0987

The heading from the start; the facts at 1s and 3s.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: 57fe8bca0f7a0987

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: delegated
- round: 5
- basis: 57fe8bca0f7a0987

none

## View: Save

### V1: What is the one thing this view says?

- by: delegated
- round: 6
- basis: f2cb709c26018eda

Cheaper than the bus.

### V2: What is every text on it, word for word?

- by: delegated
- round: 7
- basis: f2cb709c26018eda

Cheaper than the bus
The first half hour is free
After that, one euro an hour

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: f2cb709c26018eda

none

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 6
- basis: f2cb709c26018eda

The heading from the start; the facts at 1s and 3s.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: f2cb709c26018eda

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: delegated
- round: 5
- basis: f2cb709c26018eda

none

## View: Join

### V1: What is the one thing this view says?

- by: delegated
- round: 7
- basis: 3e28fa951287c74d

Your first ride is on us.

### V2: What is every text on it, word for word?

- by: delegated
- round: 7
- basis: 3e28fa951287c74d

Your first ride is on us
Sign up in two minutes
Stop whenever you like

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 3e28fa951287c74d

none

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 6
- basis: 3e28fa951287c74d

The heading from the start; the facts at 1s and 3s.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: 3e28fa951287c74d

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: delegated
- round: 5
- basis: 3e28fa951287c74d

none

## I: Interaction

### I1: Which transport controls: play, pause, restart, seek, and where are they?

- by: user
- round: 7

A small round icon button that pauses and plays, and one that goes to the next screen.

### I3: Is progress shown: a bar, a slide counter, a chapter menu?

- by: delegated
- round: 4

none

### I4: When the viewer returns to a view: restart at 0, or resume?

- by: delegated
- round: 7

restart

### I5: Are touch gestures (swipe) needed? They are not built in and need a host module.

- by: delegated
- round: 2

no

### I6: Does each view get a link of its own, a URL that opens the presentation there?

- by: delegated
- round: 4

no

## D: Visual design

### D1: Is there a brand guide, a design system, CSS or a site to match?

- by: delegated
- round: 2

none

### D2: Which colours (background, text, accent), and light, dark or both?

- by: user
- round: 3

White, soft greys and one green; light only.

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
| choice | fluid |
| detail | the screens fill the window |

### D5: Which layout does each view use: title, two columns, full-bleed media, …?

- by: delegated
- round: 8

| view | layout |
| --- | --- |
| Ride | title |
| Save | title |
| Join | title |

### D6: Which motion: kinds of transition, durations, easing, how expressive?

- by: user
- round: 2

The facts slide in with a short fade.

### D7: Under reduced-motion settings: shorten or remove transitions, or keep them?

- by: delegated
- round: 3

remove

## L: Languages

### L1: Which languages, and which is the default?

- by: delegated
- round: 3

| code | default |
| --- | --- |
| en-US | yes |

## A: Assets

_No answers yet._

## H: Custom behaviour

### H1: Does anything need code beyond the built-in operations: analytics, charts, form input, external data, gestures, a drawn or 3D scene on a canvas, a choreographed animation?

- by: delegated
- round: 7

none

## X: Accessibility

### X1: Which target: WCAG 2.2 AA, or less?

- by: delegated
- round: 1

wcag-2.2-aa

### X2: Must every interaction work with the keyboard alone?

- by: delegated
- round: 8

yes

### X3: On a view change: move focus, and announce the view to screen readers?

- by: delegated
- round: 8

| field | value |
| --- | --- |
| focus | yes |
| announce | yes |

## R: Delivery

### R1: Where does it run: a standalone page (`--bundle`), inside an existing site or app, or an offline bundle?

- by: delegated
- round: 8

| field | value |
| --- | --- |
| choice | standalone |
| detail | a page of its own |

### R2: Which browsers?

- by: delegated
- round: 8

evergreen

### R3: Which directory and entry file name?

- by: user
- round: 8

main.eligian

### R4: Are any actions shared with other presentations (a library file)?

- by: delegated
- round: 8

no

## W: Working agreement

### W1: What may the agent decide on its own during the build, beyond the delegated answers?

- by: delegated
- round: 10

nothing

### W2: When does the user look: after the first view, or only at the end? (The storyboard approval is fixed.)

- by: delegated
- round: 9

end

### W3: What is "done" beyond the tools passing?

- by: delegated
- round: 9

The three screens play and the buttons work.

## Facts

<!-- Computed by eligian_brief when it writes this file; never read back. -->

- server-eligian: -
- eligian-installed: -
- package-manager: -
- text-direction: -
- assets: none

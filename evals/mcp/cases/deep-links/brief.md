# Brief

<!-- Written by eligian_brief. Agents: change answers only through eligian_brief. People may edit by hand; the tool re-reads this file on every call. -->

> A short guide to brewing coffee in three chapters (Grind, Brew, Taste) whose chapters can be linked to. A hub with three buttons, each chapter its own timeline with a Back button. English only. The entry file is `main.eligian` in the current directory. Name the timelines `Hub`, `Grind`, `Brew` and `Taste`; the presentation starts on `Hub`. The hub has no timed content: it waits for a click. Every view has a named route, so that it has a link of its own: `hub`, `grind`, `brew` and `taste`. Opening the link of a chapter must show that chapter, with its heading, without going through the hub first. Use these element ids: `#hub`, `#grind`, `#brew` and `#taste` (the views, each visible only while its timeline is active); `#to-grind`, `#to-brew` and `#to-taste` (the hub buttons); `#back-grind`, `#back-brew` and `#back-taste` (the Back button of each chapter, which returns to the hub). A chapter opened from the hub plays from its start, also when the viewer has been on the hub for a while. Going to a chapter and back to the hub are steps the browser's own Back button can return from. An element counts as hidden when it or an ancestor has the `hidden` attribute or computes `display: none`, `visibility: hidden` or `opacity: 0` from your CSS; otherwise it is visible.

- tree: 3
- state: complete
- confirmation: none
- approval: none

## P: Purpose

### P1: What should a viewer know, feel or do afterwards?

- by: delegated
- round: 2

Viewers can brew a good cup at home, and can send someone the link of one chapter.

### P2: What does the last screen ask of the viewer?

- by: delegated
- round: 3

none

### P3: Who watches, and what do they already know?

- by: delegated
- round: 1

Home coffee drinkers; they own a grinder and a filter, and know no theory.

### P4: What tone: formal, playful, technical, …?

- by: delegated
- round: 1

Friendly and practical.

### P5: How long should it take to watch?

- by: delegated
- round: 1

viewer-paced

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

mouse, touch, keyboard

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

hub-and-chapters

### S2: Which views are there: a name and a one-line purpose for each, in order?

- by: user
- round: 3

| name | purpose |
| --- | --- |
| Hub | The hub: the heading and three chapter buttons |
| Grind | The chapter on grinding the beans |
| Brew | The chapter on pouring the water |
| Taste | The chapter on judging the cup |

### S3: Which view opens first?

- by: user
- round: 4

Hub

### S4: From each view, where can the viewer go, and how?

- by: user
- round: 4

| view | target | trigger |
| --- | --- | --- |
| Hub | Grind | click #to-grind |
| Hub | Brew | click #to-brew |
| Hub | Taste | click #to-taste |
| Grind | Hub | click #back-grind |
| Brew | Hub | click #back-brew |
| Taste | Hub | click #back-taste |

### S5: When a view's timeline ends: stay, advance, loop, or return to the hub?

- by: delegated
- round: 4

| view | end |
| --- | --- |
| Hub | stay |
| Grind | stay |
| Brew | stay |
| Taste | stay |

### S6: What drives each view's time: `raf`, `video`, `audio`, `scroll`?

- by: delegated
- round: 4

| view | provider | source |
| --- | --- | --- |
| Hub | raf | - |
| Grind | raf | - |
| Brew | raf | - |
| Taste | raf | - |

### S8: After the last view: stay, restart, or loop?

- by: delegated
- round: 4

stay

## V: One copy per view

_One section per view below._

## View: Hub

### V1: What is the one thing this view says?

- by: delegated
- round: 7
- basis: 188376da6c45d577

Pick a chapter of the coffee guide.

### V2: What is every text on it, word for word?

- by: delegated
- round: 8
- basis: 188376da6c45d577

Heading: Brewing coffee at home
Buttons: Grind, Brew, Taste

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 188376da6c45d577

| element | kind | file |
| --- | --- | --- |
| heading | text | - |
| chapter buttons #to-grind #to-brew #to-taste | button | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: delegated
- round: 6
- basis: 188376da6c45d577

Everything shows on entering the hub and stays while it is active.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: delegated
- round: 6
- basis: 188376da6c45d577

| field | value |
| --- | --- |
| duration | none |
| pacing | none |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: 188376da6c45d577

The three buttons open their chapter, which plays from its start.

## View: Grind

### V1: What is the one thing this view says?

- by: delegated
- round: 7
- basis: 8419cb41274aca12

Grind right before you brew.

### V2: What is every text on it, word for word?

- by: delegated
- round: 8
- basis: 8419cb41274aca12

Title: Grind the beans
Text: Grind right before you brew.
Tip: Aim for the feel of coarse sand.
Button: Back

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 8419cb41274aca12

| element | kind | file |
| --- | --- | --- |
| title | text | - |
| text | text | - |
| tip | text | - |
| Back button #back-grind | button | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: delegated
- round: 6
- basis: 8419cb41274aca12

The title and the text show at 0s, so the link of the chapter opens on them; the tip appears at 3s. All stay to the end (8s).

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: delegated
- round: 6
- basis: 8419cb41274aca12

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: 8419cb41274aca12

The Back button returns to the hub.

## View: Brew

### V1: What is the one thing this view says?

- by: delegated
- round: 7
- basis: a0ecbee5015db9e1

Pour slowly and give the coffee three minutes.

### V2: What is every text on it, word for word?

- by: delegated
- round: 8
- basis: a0ecbee5015db9e1

Title: Pour the water
Text: Pour slowly, in circles, just off the boil.
Tip: Give it three minutes in all.
Button: Back

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: a0ecbee5015db9e1

| element | kind | file |
| --- | --- | --- |
| title | text | - |
| text | text | - |
| tip | text | - |
| Back button #back-brew | button | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: delegated
- round: 6
- basis: a0ecbee5015db9e1

The title and the text show at 0s, so the link of the chapter opens on them; the tip appears at 3s. All stay to the end (8s).

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: delegated
- round: 7
- basis: a0ecbee5015db9e1

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: a0ecbee5015db9e1

The Back button returns to the hub.

## View: Taste

### V1: What is the one thing this view says?

- by: delegated
- round: 7
- basis: 74cac904954d8707

The taste tells you what to change next time.

### V2: What is every text on it, word for word?

- by: delegated
- round: 8
- basis: 74cac904954d8707

Title: Taste the cup
Text: Sour? Grind finer next time.
Tip: Bitter? Grind coarser next time.
Button: Back

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: delegated
- round: 5
- basis: 74cac904954d8707

| element | kind | file |
| --- | --- | --- |
| title | text | - |
| text | text | - |
| tip | text | - |
| Back button #back-taste | button | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: delegated
- round: 6
- basis: 74cac904954d8707

The title and the text show at 0s, so the link of the chapter opens on them; the tip appears at 3s. All stay to the end (8s).

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: delegated
- round: 7
- basis: 74cac904954d8707

| field | value |
| --- | --- |
| duration | 8 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 6
- basis: 74cac904954d8707

The Back button returns to the hub.

## I: Interaction

### I1: Which transport controls: play, pause, restart, seek, and where are they?

- by: delegated
- round: 8

Space plays and pauses a chapter; no buttons.

### I2: Which keys do what?

- by: delegated
- round: 5

| key | action |
| --- | --- |
| Space | play or pause the chapter |

### I3: Is progress shown: a bar, a slide counter, a chapter menu?

- by: delegated
- round: 4

none

### I4: When the viewer returns to a view: restart at 0, or resume?

- by: delegated
- round: 8

restart

### I5: Are touch gestures (swipe) needed? They are not built in and need a host module.

- by: delegated
- round: 2

no

### I6: Does each view get a link of its own, a URL that opens the presentation there?

- by: user
- round: 8

yes

## D: Visual design

### D1: Is there a brand guide, a design system, CSS or a site to match?

- by: delegated
- round: 2

none

### D2: Which colours (background, text, accent), and light, dark or both?

- by: delegated
- round: 3

Dark text on a light background with one blue accent; light only.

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
| detail | one column below 600px |

### D5: Which layout does each view use: title, two columns, full-bleed media, …?

- by: delegated
- round: 4

| view | layout |
| --- | --- |
| Hub | centred column |
| Grind | centred column |
| Brew | centred column |
| Taste | centred column |

### D6: Which motion: kinds of transition, durations, easing, how expressive?

- by: delegated
- round: 2

Short fades and slides, about 300ms, ease-out; restrained.

### D7: Under reduced-motion settings: shorten or remove transitions, or keep them?

- by: delegated
- round: 3

remove

## L: Languages

### L1: Which languages, and which is the default?

- by: user
- round: 2

| code | default |
| --- | --- |
| en-US | yes |

## A: Assets

_No answers yet._

## H: Custom behaviour

### H1: Does anything need code beyond the built-in operations: analytics, charts, form input, external data, gestures?

- by: delegated
- round: 7

none

## X: Accessibility

### X1: Which target: WCAG 2.2 AA, best effort, or none stated?

- by: delegated
- round: 9

best-effort

### X2: Must every interaction work with the keyboard alone?

- by: delegated
- round: 9

yes

### X3: On a view change: move focus, and announce the view to screen readers?

- by: delegated
- round: 9

| field | value |
| --- | --- |
| focus | no |
| announce | no |

## R: Delivery

### R1: Where does it run: a standalone page (`--bundle`), inside an existing site or app, or an offline bundle?

- by: delegated
- round: 9

| field | value |
| --- | --- |
| choice | standalone |
| detail | a page of its own, built with --bundle |

### R2: Which browsers?

- by: delegated
- round: 9

Current Chrome, Edge, Firefox and Safari.

### R3: Which directory and entry file name?

- by: user
- round: 9

main.eligian

### R4: Are any actions shared with other presentations (a library file)?

- by: delegated
- round: 9

no

## W: Working agreement

### W1: What may the agent decide on its own during the build, beyond the delegated answers?

- by: delegated
- round: 11

Colours, spacing, easing and the wording of anything the prompt does not fix.

### W2: When does the user look: after the first view, or only at the end? (The storyboard approval is fixed.)

- by: delegated
- round: 10

end

### W3: What is "done" beyond the tools passing?

- by: delegated
- round: 10

The link of each chapter opens it with its heading in view, a chapter opened from the hub plays, and each view is hidden and visible as the prompt defines them.

## Facts

<!-- Computed by eligian_brief when it writes this file; never read back. -->

- server-eligian: 1.2.0
- eligian-installed: -
- package-manager: -
- text-direction: en-US ltr
- assets: none

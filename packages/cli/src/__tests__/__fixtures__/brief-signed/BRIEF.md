# Brief

<!-- Written by eligian_brief. Agents: change answers only through eligian_brief. People may edit by hand; the tool re-reads this file on every call. -->

> A product tour in three views: an introduction, a narrated demo video and a sign-up call to action.
> It runs on the product site and has an English and a Dutch version.

- tree: 6
- state: approved
- confirmation: agent-reported 2026-12-30T22:08:12.071Z round 12 hmac-sha256:adb3ca7e2c70a7377a511b444a8a29d30a26325ddf7fa626ae17858cd6ca090e
- confirmation-message: "Yes, that is the brief."
- approval: agent-reported 2026-12-30T22:08:12.084Z hmac-sha256:5143b874dd0b04325c999d26ad351140707cbfb127a1a0957a5feb402d8a5b8e
- approval-message: "Yes, approve the storyboard."

## P: Purpose

### P1: What should a viewer know, feel or do afterwards?

- by: user
- round: 2

Viewers understand what the product does and sign up for a trial.

### P2: What does the last screen ask of the viewer?

- by: user
- round: 2

Start a free trial.

### P3: Who watches, and what do they already know?

- by: user
- round: 2

Small-business owners.
They have heard of the product but have not used it.

### P4: What tone: formal, playful, technical, …?

- by: user
- round: 1

friendly and confident

### P5: How long should it take to watch?

- by: user
- round: 1

102s

## C: Context of use

### C1: How is it used: self-paced on a web page, led by a presenter, an unattended loop, or embedded in an app?

- by: user
- round: 1

self-paced

### C2: On which devices, and which is the main one?

- by: user
- round: 2

| device | primary |
| --- | --- |
| desktop | yes |
| tablet | no |

### C3: Which inputs: mouse, touch, keyboard, clicker?

- by: user
- round: 1

mouse, keyboard

### C4: Is sound heard, or must it work muted?

- by: user
- round: 1

on

### C5: Online, or must it run offline?

- by: user
- round: 1

online

## S: Structure

### S1: Which architecture: slide deck, hub and chapters, media annotation, scrollytelling, one timed piece?

- by: user
- round: 2

slide-deck

### S2: Which views are there: a name and a one-line purpose for each, in order?

- by: user
- round: 3

| name | purpose |
| --- | --- |
| intro | Says what the product is |
| demo | Shows the product in a narrated video |
| signup | Asks the viewer to start a trial |

### S3: Which view opens first?

- by: user
- round: 4

intro

### S4: From each view, where can the viewer go, and how?

- by: user
- round: 4

| view | target | trigger |
| --- | --- | --- |
| intro | demo | the Next button or the right arrow key |
| demo | signup | the Next button or the right arrow key |
| signup | intro | the Start over button |
| demo | intro | the left arrow key |
| signup | demo | the left arrow key |

### S5: When a view's timeline ends: stay, advance, loop, or return to the hub?

- by: user
- round: 4

| view | end |
| --- | --- |
| intro | advance |
| demo | stay |
| signup | stay |

### S6: What drives each view's time: `raf`, `video`, `audio`, `scroll`, `keyboard`?

- by: user
- round: 4

| view | provider | source |
| --- | --- | --- |
| intro | raf | - |
| demo | video | media/demo.mp4 |
| signup | raf | - |

### S7: Is there a Start button before media with sound?

- by: user
- round: 7

yes

### S8: After the last view: stay, restart, or loop?

- by: user
- round: 4

stay

## V: One copy per view

_One section per view below._

## View: intro

### V1: What is the one thing this view says?

- by: user
- round: 7
- basis: fffc6729a17e91e6

The product keeps your bookkeeping in one place.

### V2: What is every text on it, word for word?

- by: user
- round: 7
- basis: fffc6729a17e91e6

Meet Ledgerly
Your books, in one place.

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: user
- round: 5
- basis: fffc6729a17e91e6

| element | kind | file |
| --- | --- | --- |
| hero | image | media/hero.png |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 5
- basis: fffc6729a17e91e6

The hero image fades in, then the title, then the subtitle.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: fffc6729a17e91e6

| field | value |
| --- | --- |
| duration | 12 |
| pacing | fixed |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: fffc6729a17e91e6

The Next button goes to the demo.

## View: demo

### V1: What is the one thing this view says?

- by: user
- round: 7
- basis: 1e7a220be8b004cd

Bookkeeping takes minutes, not hours.

### V2: What is every text on it, word for word?

- by: user
- round: 8
- basis: 1e7a220be8b004cd

See it in action

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: user
- round: 5
- basis: 1e7a220be8b004cd

| element | kind | file |
| --- | --- | --- |
| demo video | video | media/demo.mp4 |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 6
- basis: 1e7a220be8b004cd

The title shows, then the video plays; captions follow the narration.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: 1e7a220be8b004cd

| field | value |
| --- | --- |
| duration | 90 |
| pacing | cues |
| cues-from | the product team |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: 1e7a220be8b004cd

The video toggles play and pause on click.

## View: signup

### V1: What is the one thing this view says?

- by: user
- round: 7
- basis: fe7bbc25c40433e7

Starting a trial is free.

### V2: What is every text on it, word for word?

- by: user
- round: 8
- basis: fe7bbc25c40433e7

Start your free trial
No credit card needed.

### V3: What is on screen besides text: images, video, lists, figures, buttons?

- by: user
- round: 5
- basis: fe7bbc25c40433e7

| element | kind | file |
| --- | --- | --- |
| signup button | button | - |

### V4: What appears, changes and disappears, in what order, and what stays to the end?

- by: user
- round: 6
- basis: fe7bbc25c40433e7

The heading and the button appear together and stay.

### V5: How long does the view last, and what paces it: fixed seconds, cue points of the media (and who supplies them), or a staggered list?

- by: user
- round: 6
- basis: fe7bbc25c40433e7

| field | value |
| --- | --- |
| duration | none |
| pacing | none |
| cues-from | - |

### V6: Which elements react to a click or hover, and what does each do?

- by: user
- round: 5
- basis: fe7bbc25c40433e7

The button opens the trial form in a new tab.

## I: Interaction

### I1: Which transport controls: play, pause, restart, seek, and where are they?

- by: user
- round: 8

Play and pause at the bottom of the demo view.

### I2: Which keys do what?

- by: user
- round: 6

| key | action |
| --- | --- |
| ArrowRight | next view |
| ArrowLeft | previous view |
| Space | play or pause the demo video |

### I3: Is progress shown: a bar, a slide counter, a chapter menu?

- by: user
- round: 4

counter

### I4: When the viewer returns to a view: restart at 0, or resume?

- by: user
- round: 8

restart

### I6: Does each view get a link of its own, a URL that opens the presentation there?

- by: user
- round: 4

no

## D: Visual design

### D1: Is there a brand guide, a design system, CSS or a site to match?

- by: user
- round: 2

The Ledgerly brand guide, version 3 (colours, type, logo use).

### D2: Which colours (background, text, accent), and light, dark or both?

- by: user
- round: 3

White background, navy text, green accent; light only.

### D3: Which fonts, from where (system, files in the project, a CDN), under which licence?

- by: user
- round: 3

| font | source | file | licence |
| --- | --- | --- | --- |
| Arial | system | - | - |

### D4: A fixed-ratio stage scaled to the window (which ratio), or a fluid layout (which breakpoints)?

- by: user
- round: 3

| field | value |
| --- | --- |
| choice | fixed-ratio |
| detail | 16:9 |

### D5: Which layout does each view use: title, two columns, full-bleed media, …?

- by: user
- round: 8

| view | layout |
| --- | --- |
| intro | title over a full-bleed image |
| demo | full-bleed media |
| signup | centred call to action |

### D6: Which motion: kinds of transition, durations, easing, how expressive?

- by: user
- round: 2

Gentle fades and slides, 400 ms, ease-out.

### D7: Under reduced-motion settings: shorten or remove transitions, or keep them?

- by: user
- round: 3

shorten

### D8: Which imagery: photos, illustrations, icons, and from where?

- by: user
- round: 8

Product photos from the brand library.

## L: Languages

### L1: Which languages, and which is the default?

- by: user
- round: 3

| code | default |
| --- | --- |
| en-US | yes |
| nl-NL | no |

### L2: Who supplies each translation, and when?

- by: user
- round: 8

| language | supplier | when |
| --- | --- | --- |
| en-US | the marketing team | now |
| nl-NL | a translation agency | before launch |

### L3: Where does the viewer switch language, and what does the switch look like?

- by: user
- round: 9

A language toggle in the top right corner.

### L4: Which assets differ per language: audio, video, subtitles, images with text?

- by: user
- round: 6

none

## A: Assets

### A1: For each asset that does not exist yet: who delivers it, and when?

- by: user
- round: 7

| asset | who | when |
| --- | --- | --- |
| media/hero.png | x | y |
| media/demo.mp4 | x | y |

### A2: May the build use placeholders for missing assets, and of what kind?

- by: user
- round: 9

| field | value |
| --- | --- |
| choice | yes |
| kind | grey boxes with the asset name |

### A3: Which licence or credit lines must be shown?

- by: user
- round: 9

none

### A4: For video and audio: poster image, captions track, loop, muted start?

- by: user
- round: 9

| file | poster | captions | loop | muted |
| --- | --- | --- | --- | --- |
| media/demo.mp4 | media/demo-poster.jpg | media/demo.vtt | no | no |

### A5: What is the alt text of each meaningful image?

- by: user
- round: 9

| image | alt |
| --- | --- |
| media/hero.png | z |

### A6: Are the files in the project, or at remote URLs?

- by: user
- round: 9

project

## H: Custom behaviour

### H1: Does anything need code beyond the built-in operations: analytics, charts, form input, external data, gestures, a drawn or 3D scene on a canvas, a choreographed animation?

- by: user
- round: 7

none

## X: Accessibility

### X1: Which target: WCAG 2.2 AA, or less?

- by: user
- round: 1

wcag-2.2-aa

### X2: Must every interaction work with the keyboard alone?

- by: user
- round: 9

yes

### X3: On a view change: move focus, and announce the view to screen readers?

- by: user
- round: 10

| field | value |
| --- | --- |
| focus | yes |
| announce | yes |

### X4: Captions or a transcript for speech?

- by: user
- round: 10

captions

### X5: A pause control for content that advances by itself?

- by: user
- round: 10

yes

## R: Delivery

### R1: Where does it run: a standalone page (`--bundle`), inside an existing site or app, or an offline bundle?

- by: user
- round: 3

| field | value |
| --- | --- |
| choice | embedded |
| detail | the product site's tour page |

### R2: Which browsers?

- by: user
- round: 10

The last two versions of Chrome, Edge, Firefox and Safari.

### R3: Which directory and entry file name?

- by: user
- round: 10

main.eligian

### R4: Are any actions shared with other presentations (a library file)?

- by: user
- round: 10

no

## W: Working agreement

### W1: What may the agent decide on its own during the build, beyond the delegated answers?

- by: user
- round: 12

Spacing, easing and the exact timing within each view.

### W2: When does the user look: after the first view, or only at the end? (The storyboard approval is fixed.)

- by: user
- round: 10

first-view

### W3: What is "done" beyond the tools passing?

- by: user
- round: 11

The marketing lead approves both language versions.

## Facts

<!-- Computed by eligian_brief when it writes this file; never read back. -->

- server-eligian: 0.0.0-development
- eligian-installed: -
- package-manager: npm
- text-direction: en-US ltr, nl-NL ltr

| asset | kind | state |
| --- | --- | --- |
| media/hero.png | image | missing |
| media/demo.mp4 | video | missing |

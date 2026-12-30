# Roadmap: accessible presentations by default (spec 065)

From 2026-12-29 (Eligian commit `ace8ec2`, Eligius 4.9.1). Status: phases 1 to 3 done; phase 4 built, baseline run done; the rest not started.

## 1. Goal and non-goals

### Goal

A presentation made with Eligian is accessible unless its author decides otherwise, and the tools say so when it is not.

The MCP server leads: it asks, advises and verifies. It is not enough by itself, for two reasons. Advice is forgotten where a failing check is not, and some barriers are in what Eligian and Eligius put on the page, where no author can reach them. So the order is: good defaults, then checks, then the guide that points at those checks. Eligius gets a short list of changes of its own.

The yardstick is WCAG 2.2 AA, plus one criterion of level AAA: 2.3.3, motion that can be turned off. Presentations are mostly motion.

### Non-goals

- A claim or certificate of conformance. Automatic checks find a part of the problems; the rest needs a person with a keyboard and a screen reader.
- Writing alt text, captions or transcripts for the author. The tools ask for them and notice when they are missing.
- Accessibility of the VS Code extension and of Eligius DevTools.
- Accessibility of an MP4 from `eligian render`, apart from what the picture shows (contrast, burnt-in captions).

### Success criterion

1. A new presentation from each starter gives no finding in the checks of phases 2 and 3.
2. Every example gives no finding, or carries a written reason why not.
3. In the evals, a brief whose user says nothing about accessibility still ends in a program that passes those checks.
4. The tour can be followed from start to end with the keyboard alone, and with a screen reader (by hand, noted in the compliance file).

## 2. Where it stands

### What works

| Part | What it does |
|---|---|
| The brief | `X1` (target), `X2` (keyboard only), `X3` (focus and announcement on a view change), `X4` (captions or transcript), `X5` (pause control), `D7` (reduced motion), `A5` (alt text) in `packages/cli/src/mcp/brief/tree.ts` |
| Eligius operations | `announceToScreenReader`, `setFocus`, `setElementAttributes` |
| Eligius controllers | `NavigationController` (`aria-current`; role, tab stop, Enter and Space on elements that are not a link or button), `ScrubberController` (`aria-valuetext`), `PlayToggleController` (`aria-label` that follows the state), `LanguageController` (`aria-current`) |
| `animateWithClass` | Does not wait for an animation that reduced motion has switched off |
| The starters | Use real `<button>` elements |

### What is missing

| # | Gap | Where | Can the author solve it today? |
|---|---|---|---|
| G1 | A bundle says `<html lang="en">` whatever its language. Only a program with a `LanguageController` corrects it at run time. A screen reader then reads Dutch with English pronunciation (WCAG 3.1.1) | `html-generator.ts:109`, `runtime-bundler.ts:277-301` | No, except by adding a language menu |
| G2 | The starters have no `prefers-reduced-motion` rule, and of the 12 example folders only `eligian-tour` and `race` have one | `starters.ts`, `examples/` | Yes |
| G3 | A `.beat` is hidden with `opacity: 0` only. It stays in the accessibility tree, so a screen reader reads every beat before its time, and a button in it can be reached with Tab while it cannot be seen | `starters.ts:195`, `css-conventions.md:32` | Yes, but the guide teaches the opposite |
| G4 | Nothing looks at the result: no check for alt text, names of controls, click targets or contrast, and `eligian_verify` does not compare the program with the brief's answers | `check/`, `mcp/tools/verify.ts` | No |
| G5 | The `X` questions carry no `docs`, there is no accessibility chunk, `X1` offers `none`, and "you decide" lets the model choose it | `tree.ts:815-852` | – |
| G6 | `animate` and `tween` ignore the reduced-motion setting, and CSS cannot reach their motion | Eligius | Only with a host module |
| G7 | `setFocus` runs again on a seek (section 2.1) | Eligius | In part: `setFocus` in `on enter` |
| G8 | The `<video>` that Eligius creates has no caption tracks. `SubtitlesController` puts captions on the page, which is a valid way to caption; what is missing is that the visitor can turn them on and off and that existing `.vtt` files can be used | Eligius | In part |

### 2.1 Measured: a seek takes the focus

Tested on 2026-12-29 with Eligius 4.9.1 in jsdom: a timeline action from 5 to 8 seconds with `selectElement`, `setFocus` and `announceToScreenReader`, with the focus put on a range input before the steps.

| Step | Focus after it |
|---|---|
| `seek(6)`, into the range | **on the heading** |
| `seek(6.5)`, inside the range | on the range input |
| `seek(10)`, then `seek(6)` | **on the heading** |

So someone who moves the scrubber with the arrow keys loses it as soon as they enter such a range, and the next key press goes elsewhere. The message is announced too, which can be useful after a seek.

The second row shows the way around it until Eligius changes: an action that is already active is not started again. `on enter` compiles to an action from 0 without an end, so a `setFocus` there should run on a view change and not on a seek within the view. Phase 4 tests this before the guide says it.

## 3. Decisions

Decided by the user on 2026-12-29.

| # | Question | Decision | Rejected |
|---|---|---|---|
| D1 | Is accessibility something to choose, or the starting point? | **Starting point.** `X1` becomes "WCAG 2.2 AA, or less, and why?", the recommendation is always AA, and an answer of "you decide" records AA. Less than AA needs the user's own answer | Keep the three options and only recommend AA |
| D2 | How strict are the static checks? | **Warnings** in `eligian check` and the editor, with codes `a11y-*`, on by default, `--no-a11y` and a setting `eligian.validation.accessibility` | Off by default; errors |
| D3 | Where do the checks on the rendered page run? | **In the browser of `eligian look`**, as a command `eligian a11y` and a step of `eligian_verify`. Without a browser the step is `skipped` and says so | Only in `eligian look` |
| D4 | Own rules or axe-core for the rendered page? | **axe-core** (4.14.1, MPL-2.0), as a dependency of the CLI that is only loaded for this. It covers names, roles, ARIA and contrast with rules others maintain | Own rules for contrast and names |
| D5 | How is a beat hidden? | **`opacity: 0` with `visibility: hidden`**, both in the transition. It leaves the accessibility tree and the tab order, and still fades | Keep it readable from the start |
| D6 | Process | One pass per phase on a branch; phase 2 and later may use a phase workflow | A phase workflow for all of it |

D5 has a price. With hidden beats, what a screen reader can read depends on the time, as for everybody else, so the pause control (`X5`) and announcements matter more. The alternative reads everything at once, in the order of the layout.

## 4. Phases

Phases 1 to 4 are Eligian only and need nothing from Eligius. Phase 5 is work in the Eligius repository and can start at any time. Phase 6 takes it into Eligian.

### Phase 1: defaults (G1, G2, G3)

**Status: ✅ COMPLETE (2026-12-29)**. What came out differently, or is good to know for the later phases:

- `.is-visible` has `visibility: inherit`, not `visible`: it cannot show through a hidden view (the risk of section 5).
- Reduced motion takes away what moves, grows or turns, and keeps the fades. So `canvas-globe` and `languages`, whose CSS only fades, have no such rule, and `gsap-animations` has none because its motion is GSAP's (G6). `a11y-motion-without-reduced` (phase 2) must not warn about a fade.
- The tour scrolls smoothly in real time, so two runs of `eligian look` on the unchanged tour give different pictures. Phase 3 has to wait for the scroll, or switch it off.
- The preview of the VS Code extension still says `<html lang="en">`.

1. **Page language**: `generateHTML` takes the language of the configuration (`config.language`, which the compiler always fills in). The `LanguageController` code stays: it changes the language later.
2. A program without a `languages` block gets `en-US` from the compiler, right or not. The docs and the brief say: declare `languages` for a presentation in one other language too.
3. **Starters**: D5 for `.beat`, a `prefers-reduced-motion` rule, a visible focus style.
4. **`css-conventions`, `layout-html`, `presentation-patterns`**: the same pattern as the starters.
5. **Examples**: a reduced-motion rule wherever there is motion in CSS, and D5 where beats hold controls or text.

Exit: a program whose default language is `nl-NL` bundles to `<html lang="nl-NL">`; `init.spec.ts` green; the example gates green, `smoke:examples:determinism` included; the starters look the same with motion on (`eligian look` before and after).

### Phase 2: checks on the source (G4)

**Status: ✅ COMPLETE (2026-12-29)**. What came out differently, or is good to know for the later phases:

- It is `checkProgramAccessibility` in `packages/language/src/a11y/`. It reads the compiled program, so a program with errors is not checked. `css-select` (already in the lockfile) matches selectors to elements.
- `a11y-click-target-not-operable` is silent when a button does the same, or when a control lies inside the element: its click arrives there too.
- `a11y-control-without-name`: a `ScrubberController` gives its slider no name, and a `PlayToggleController` names its button only with translation keys. Without them the button is reported.
- `a11y-motion-without-reduced` leaves `transition: all` alone, because what it moves is not known. The page check of phase 3 can see it.
- `a11y-focus-outline-removed` looks at `:focus` rules only. `button { outline: none }` removes the ring as well, and is not found yet.
- The one quick fix is that of `a11y-focus-outline-removed`: it deletes the declaration.
- Found and corrected: the clock in the tour was a `<span>` with an `on click`, the example of `setFocus` was in a timed event, and seven reference programs of the evals had a gap.
- Not corrected: `website/engine/specimen.eligian` has an `on click` on a `<div>`. That page shows a recording and names the element in its text, so both have to change together.
- The accessibility check adds at most 0.6 s to `check:examples`, within the noise: 5.1, 5.3 and 5.6 s with `--no-a11y`, 5.7, 5.3 and 5.9 s with the check.

New warnings in `eligian check`, the MCP tools and the language server, at their place in the source or the layout:

| Code | Finds | WCAG |
|---|---|---|
| `a11y-image-without-alt` | `<img>` without `alt` in a layout or an HTML import (`alt=""` is fine: decoration) | 1.1.1 |
| `a11y-control-without-name` | A button, link or input without text, label or `aria-label`. A `LabelController` or `PlayToggleController` that fills it counts | 4.1.2 |
| `a11y-click-target-not-operable` | `on click` on an element that is no button, link or input and has no role with a tab stop. An `on key` that does the same is not enough: the element still has no role | 2.1.1, 4.1.2 |
| `a11y-motion-without-reduced` | CSS transitions or animations that move something, in a program without any `prefers-reduced-motion` rule. Once per program | 2.3.3 |
| `a11y-focus-outline-removed` | `outline: none` or `0` on a `:focus` or `:focus-visible` rule that puts nothing in its place | 2.4.7 |
| `a11y-focus-in-timed-range` | `setFocus` in a timed event (G7). Removed again when Eligius has solved it | 2.4.3 |

Each gets a diagnostic card in `knowledge/curriculum/diagnostics/`, and a quick fix where there is one right answer (`role` and `tabindex` are not one: the fix is a `<button>`).

A check that cannot know says nothing. An element made by `createElement`, a selector from a parameter or markup from a host module is left to phase 3.

Exit: a fixture per code, with a case that must stay silent; no finding in the examples; the time of `check:examples` measured before and after.

### Phase 3: checks on the page (G4)

**Status: ✅ COMPLETE (2026-12-29)**. What came out differently, or is good to know for the later phases:

- **The positions are the ends of the beats**, not their starts: the last moment before something else starts or ends. At the start of a beat the element is not there yet when a `tween` or `animate` brings it in. Items that follow each other within a second and stay are looked at once, together.
- **Nothing half-faded is measured**: a position is measured when its transitions have ended. An element that stays at a low `opacity` is.
- **`eligian a11y` takes patterns**, as `eligian check` does, so that one command does all examples. Libraries are skipped.
- **Own codes** beside the rules of axe-core (`a11y-<rule>`): `a11y-control-not-reached`, `a11y-focus-not-visible`, `a11y-focus-trapped`, `a11y-reduced-motion-hides`. What the rules cannot decide goes to a list of its own, `lookAt` in `eligian_verify`.
- **Rules left out**: `bypass` (a presentation has no blocks to skip), and doubts about a text of one character or an icon.
- **The comparison with the brief** does not need the browser, and is also done when the page check is skipped. `X3` is asked of programs with more than one view. An operation of a host module may do what is missing, so it counts as done. `X4` = transcript is not compared: what a transcript is cannot be known.
- **Without a browser** the step is `skipped` and `next` tells the agent to say so to the user. The command itself fails then, so that CI cannot pass unnoticed.
- **Time.** The step runs next to the smoke play and adds at most 0.4 s to `eligian_verify`: the `chapters` starter 4.6 s with it and 4.4 s without, `slide-deck` 4.4 and 4.2, `languages` 5.9 and 5.9, `race/aloud` 7.8 and 7.8, `quiz` 9.7 and 9.3 (one run each). By itself the command needs about 0.2 s per position. All examples take 50 s, of which the tour 33 (120 positions). So the step visits every beat; the way out in the risks below was not needed.
- **Found and corrected in the examples**: in the tour, cards that were list items and links at the same time, code panes that scroll but could not be reached with the keyboard, and texts dimmed by `opacity` or grey on a lighter background; in `gsap-animations`, cards that lost their name when another one is open. The docs of `NavigationController` had the list items too.
- **Not looked at**: what only a click or a key brings on the page, and other sizes than 1280 x 720 (`--size`). The command says the first every time.

1. `eligian a11y <entry>` (D3, D4) visits the positions that `eligian look` would (where the events start) and runs the rules on the page as it is there. It shares the browser, bundle and stepped clock of `eligian look`.
2. Contrast is measured when a transition has ended, or a half-faded text is reported. Text over an image, video or canvas cannot be measured: it is listed as "look at this yourself", not as passed.
3. The same finding at ten positions is one finding, with its first position.
4. A walk with the Tab key: every control on screen is reached, nothing invisible is, and the focus does not get stuck.
5. A run with `prefers-reduced-motion: reduce`, to see that every view still shows its content.
6. `eligian_verify` gets a step `accessibility`, with the brief next to the result: `X2` = yes needs the Tab walk clean, `X3` = yes a focus move and an announcement in each view's `on enter`, `X4` = captions a `SubtitlesController` (or tracks, phase 6), `X5` = yes a pause control, `D7` a reduced-motion rule, `A5` the alt texts in the layout.
7. CI runs it on the examples in the browser that the render specs use.

Exit: each rule proven on a fixture that fails and one that passes; the examples clean; the extra time in `eligian_verify` measured and written down here.

### Phase 4: what the MCP server teaches (G5)

**Status: built, baseline run done (2026-12-29)**. What came out differently, or is good to know for the later phases:

- **The baseline** (`bike-teaser`, arm A1, Sonnet 5.5, one run of 71 s, list price $0.42): no accessibility findings, and focus, announcement and pause control in place (`accessibility.clean` passes); rubric 4 of 5. **The gate as a whole failed**, on `storyboard.beatsCovered`: the storyboard has a row `click #pause | toggle`, the program does that with a `PlayToggleController` in `init`, as the guide says, and the assertion knew listeners in `on enter` only. It accepts that controller now, and the same project, graded again without a new agent run, passes the gate. The run starts from a filled-in brief that already says AA, so it shows that the agent builds what the brief asks, not that the interview gets there.
- **The why of "less than AA" is a question of its own, `X6`**, not a field of `X1`. So a brief that was signed with `best-effort` stays readable and approved. `X6` is asked only after `best-effort` or `none`, and like less than AA itself it cannot be delegated.
- **`X1` is in the first round without new prerequisites** on the questions about colours and motion: those would have made the answers of signed briefs stale. The first round is now `X1`, `C1`, `P5`, `C4`, `P4`, `C3`, `C5`; `P3` moved to the second.
- **`on enter` runs on a view change and not on a seek within the view**: tested (`mcp-runtime-claims.spec.ts`), as the note under G7 asked. A hidden heading does not take the focus, so the heading of a view is no beat.
- **An announcement is not translated.** In a presentation in several languages the heading says where you are, and the brief of `three-chapters` has `announce` = no for that reason. A localized announcement is a wish for phase 5.
- **When views follow each other by themselves, only announce**: moving the focus takes somebody off the pause button. (`eligian smoke --determinism` refuses such a program anyway: the last position belongs to two timelines. That was so before this spec.)
- **The `chapters` starter moves the focus**, because `decisions` quotes it.
- **The findings are recorded, not judged**: each eval record has the `a11y-*` codes of `check` and of `eligian a11y`, and the summary has a column for them. The prompt of the rubric is unchanged. The new assertion `accessibility.clean` makes them count; `bike-teaser`, the new case, uses it. Its user asks for light greys and a round icon button, and says nothing about accessibility.
- **The briefs of all 14 cases** have AA, and `X2` = yes. `X3` stays no for `port-from-json`, which has to equal its JSON. A browser now looks at every reference solution (`mcp-solutions-*.spec.ts`); one had grey text with too little contrast.
- **Corrected from phase 3**: `eligian_verify` never compared `X3` with the program (it looked for `true` where the brief has `"yes"`), and it called captions that are timed elements missing. `eligian look` called the text of an announcement outside the page.

1. **A chunk `accessibility`**, short, with one pattern per situation: a view change (focus on the heading in `on enter`, an announcement), a beat, a control, captions, a pause control, motion and its reduced form, a canvas or chart with a text beside it. Every pattern is a compiled probe. It ends with the check by hand, with the keyboard and a screen reader.
2. **The brief**: D1 for `X1`; `docs: ['accessibility']` on every `X` question, `D7` and `A5`; `TREE_VERSION` up. `X1` moves to the front of the interview, because colours, motion and structure depend on it.
3. **What the user hears**: the agent recommends in terms of their audience ("captions, because people watch this in an open office"), and tells them what is left out when they choose less.
4. **`interview`, `decisions`, `verification-ladder`, `storyboard`**: the accessible form is the normal form in their examples, not a section at the end.
5. **Evals**: the rubric counts the findings of phases 2 and 3 in every case. One new case whose user never mentions accessibility. The briefs of the cases that now say `best-effort` or `X2` = no are looked at again.

Exit: success criterion 3, shown by one baseline: a single run of `bike-teaser`. No repeats, no other cases and no comparison with a run from before phase 1 (decided 2026-12-29: about a hundred agent runs cost far more than they would tell).

### Phase 5: Eligius (G6, G7, G8)

**Status: 🚧 IN PROGRESS (2026-12-30)**. Points 1 to 3 are released in Eligius 4.10.0. Point 4 is **assumed, not tested**: nobody had a screen reader at hand, so `announceToScreenReader` is unchanged, on the assumption that its first message is read. To test when someone has NVDA or VoiceOver; if the first message is missed, create the region at `init()`. What came out differently, or is good to know for phase 6:

- **Reduced motion works per step, not "the end state from the start".** One tween with keyframes that comes in and goes out is the pattern the Eligius README recommends, and its end state is invisible: the rule below would have hidden the content. Now a step (a tween, a keyframe, one element of a stagger) that moves, grows or turns something jumps to its own end when it starts. A step that only fades or changes a colour plays as usual. All times stay, and a seek shows the same as playing. `keepMotion: true` on `tween` or `runChoreography` is the way out for motion that is the content.
- A step that does both (`{autoAlpha: 0, y: 40}`) jumps as a whole, so the element appears without its fade.
- The default is `'full'`, so an existing presentation does not change. `'system'` follows the setting also when it changes while the page is open. The services have `prefersReducedMotion()`, the `build` of a choreography gets `reducedMotion`.
- Not reached by the option: `scrollToElement` and `scrollToPosition` with `behavior: 'smooth'`, `LottieController`, videos and the Flip recipe.
- `setFocus` also does nothing when a seek **ends** its action. The operation scope says so as `bySeek`, so other operations can do the same. A deep link, Back and a timeline change do move the focus.
- Captions: `tracks: [{src, srclang, label?}]` and `showCaptions` (default: hidden) in the settings of `VideoPositionSource`; `CaptionsToggleController` with `translationKey`. The language falls back from `nl-NL` to `nl`, then to the first file. The files must be on the same origin as the page.

To hand over to the Eligius repository, in this order:

1. **Reduced motion** (G6). An engine option `motion: 'system' | 'full' | 'reduced'`, readable through the services so that controllers, renderers and choreographies can follow it.
   - `animate`: the end state at once, and the operation resolves.
   - `tween` and choreographies: not every tween is decoration, some show the data. The default is that a tween shows its end state from its start, with a way for one tween to say that it must keep moving. A seek has to give the same picture as playing.
   - `animateParameter`: unchanged. It usually is the content; the option is there for the renderer to use.
   - To decide there: `'system'` as the default changes existing presentations for visitors with the setting. That is the point of it, but it belongs in a major version or behind the option.
2. **`setFocus` and seeks** (G7): no focus move when a seek starts the action; a focus move when a navigation does. The engine already tells the two apart (`jumpStart` has `"seek"` or `"navigate"`). Also worth having: `preventScroll`, and a warning when the element cannot take the focus.
3. **Caption tracks** (G8): `tracks` beside `sources` and `poster` in the video position source, as `<track>` elements, following `language-change`. The engine creates the video without the browser's controls, so this needs a way to switch captions on and off, such as a `CaptionsToggleController`.
4. **`announceToScreenReader`** makes its live region on the first use, and waits 100 ms before it writes. Try with NVDA and VoiceOver whether the first message is always read; if not, create the region at `init()`.

### Phase 6: Eligius into Eligian

**Status: built (2026-12-30), waits for an Eligius release with one fix.** What came out differently, or is good to know:

- **Open: `captions shown` with more than one language shows them all at once in Chrome**, with Eligius 4.10.0: it switches the other tracks on when the video loads. Captions that start hidden are not affected. The fix (`VideoPositionSource` sets the modes again on `change`) has to be released in Eligius and installed here before the CLI is published.
- **The syntax is a block in the timeline**, in the form of `languages`: `captions { "en-US" "./media/intro.en.vtt" }`, and `captions shown { … }` for on from the start. Not an `import`: a caption file belongs to one recording. It also works with `audio`, when the player has a size.
- **The files go into the configuration as data URIs**, in a bundle and in the preview: a browser loads captions only from the origin of the page, which a page opened from disk and a webview do not have.
- `eligian check` has `captions-file-missing` and `captions-not-webvtt` (an SRT file).
- **`eligian render` has no option of its own**: `'system'` in a browser that is set to no preference is the full motion.
- **`smoke --determinism` runs its second time only when something follows the setting** (`animate`, `tween`, `runChoreography`, or a host module that mentions reduced motion). For every program with a host module the tour took twice as long and nothing could differ.
- **Success criterion 4**: `eligian a11y` walks the tour with the Tab key without findings. The part with a screen reader is **not done**: nobody had one at hand (as in phase 5).

1. The bundle, `eligian dev` and the preview use `motion: 'system'`; `eligian render` uses `'full'` (it already asks its browser for `no-preference`). `eligian smoke --determinism` also runs with `'reduced'`.
2. Syntax for caption files, and their import, bundling and "file is missing" check. The form is the spec's to propose.
3. The checks and the guide follow: `a11y-focus-in-timed-range` goes, `a11y-motion-without-reduced` covers only CSS, captions can be tracks.

Exit: the `video` starter has a caption file; the tour passes success criterion 4.

## 5. Risks

- **Too many warnings.** An agent that must reach zero warnings will write `alt="image"` to get there. The cards say what a good text is, the rubric of the evals looks at it, and rules that guess do not go in.
- **Existing programs get new warnings.** `eligian check` may fail in someone's CI after an update. The CHANGELOG names the codes and `--no-a11y`.
- **A passing check is taken for "accessible".** The output says what was not checked, every time.
- **Time.** Phase 3 needs a browser and visits many positions. If `eligian_verify` gets too slow for agents, the step visits the starts of the views only and `eligian a11y` does the rest.
- **D5 and other CSS.** `visibility` inherits, but a child with `visibility: visible` shows through a hidden parent. The beats of the examples need a look for that.
- **MCP knowledge budgets**: a new chunk has to fit, as in the roadmaps of specs 060 and 061.

## 6. What can be done first

Phase 1, point 1 (the page language) stands by itself: it is small and improves every bundle that is not in English. Phase 5 depends on releases of another repository, so it helps to hand it over early.

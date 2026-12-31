# Roadmap: presentations that talk to each other (spec 067)

What the code does was read, and partly tried, on 2026-12-31 (Eligius 4.12.0, Eligian CLI 1.15.1, extension 1.11.0); re-verify it before use.

## 1. Goal and non-goals

### Goal

Two or more running presentations send each other messages, declared and checked in Eligian. That makes *presenting live* possible:

- **Speaker view**: notes, clock and what comes next on the laptop, the presentation on the projector.
- **Remote**: a phone that steps through the presentation, or a control you design yourself.
- **Audience**: people answer on their phones, and the presentation shows the result.

### Non-goals

- One eventbus for two engines. Eligius warns about it: a command reaches both engines, and only the first answers a request such as the position. It also cannot leave the page.
- Frame-exact playing in step on several screens. A message arrives when it arrives.
- A hosted server. It costs money, and it receives data of the audience. Decide on it after phase 5.
- Storing messages, accounts, chat.

### Success criterion

`examples/live-quiz` has two programs that share one file of message declarations. A click in `phone.eligian` raises a bar in `stage.eligian` in another window, and a wrong argument is an error in the editor. After phase 5 the same two programs work with a real phone, without a change to either.

## 2. Where it stands

### What is there

- **It works today with a host module.** Tried: two bundles in two windows, `BroadcastChannel` in `host.ts`, a host operation to send, and `setup({ eventbus })` to receive. A click in one changed the text in the other.
- Eligius starts event actions by name **and topic** (`ActionRegistryEventbusListener`), so one event `message` with the name of the message as its topic needs no new mechanism.
- An operation can know that playback started it (`automatic`) and the run context that a seek did (`bySeek`).
- `eligian dev` already talks to its page with server-sent events and `POST`, so a relay needs no new dependency.

### What is in the way

- **G1.** The host module is untyped code that every author would write again, and `on event` accepts only the events Eligius has. The trial had to borrow `engine-command-error`.
- **G2. A message can run a script.** Tried: a message with `<img onerror=…>`, shown with `setElementContent`, ran it in the other window. That operation inserts HTML by design. Between your own windows this is harmless; from an audience it is an attack.
- **G3.** A window that opens late, or reloads, has missed everything that was sent.
- **G4.** Eligian has no speaker notes.
- **G5.** `eligian dev` listens on `localhost` only, so a phone cannot reach it. That is right: it serves the sources too.
- **G6.** A bundle does not run from `file://` (the browser refuses its module script; tried in Chromium), so presenting live needs a server. `eligian dev` is one for now.

## 3. The language (proposed)

A library declares the messages, and both programs import them:

```
library quiz

message vote(choice: string)
message question(number: number) kept
```

```
// phone.eligian
import { vote, question } from "./quiz.eligian"
channel "quiz-night"

on message question action ShowQuestion(number) [ … ]

timeline "phone" in "#app" using raf {
  on enter [ on click "#a" send vote("A") ]
}
```

```
// stage.eligian
import { vote, question } from "./quiz.eligian"
channel "quiz-night"

on message vote action CountVote(choice) [ … ]
```

- `send <message>(<arguments>)` is an operation in any block, and a verb of `on click` / `on key`.
- `on message` takes its types from the declaration.
- `kept`: a window that joins later gets the last one.

## 4. Decisions

| # | Question | Decision | Status |
|---|---|---|---|
| D1 | A shared eventbus, or messages? | Messages | Proposed 2026-12-30 |
| D2 | What travels? | Only declared messages. The events of the engine never leave the page by themselves | Proposed |
| D3 | What can an argument be? | A string, number or boolean. No objects or elements: every transport can carry these, and they can be checked on arrival | Proposed |
| D4 | What is checked on arrival? | Name, number and types of the arguments, a maximum length. Anything else is dropped with a warning in the console: the other side can be an older version, or not a presentation at all | Proposed |
| D5 | A message in `setElementContent` (G2)? | **An error in Eligian**, also through a variable or an action. Eligius gets an operation that puts plain text in the selected element; now only `createElement` can, for a new one | Proposed |
| D6 | Does a seek send? | No. A seek or jump runs the actions on its way again, and the others would get votes nobody gave. Playing does send | Proposed |
| D7 | Does the sender get its own message? | No, as with `BroadcastChannel`. An action that needs both does both | Proposed |
| D8 | Who has the state? | The program that you make responsible for it, normally the stage. The channel only keeps the last `kept` message of each kind | Proposed |
| D9 | Where does the transport live? | Eligius has a small interface (send, receive, close) with `BroadcastChannel` as the default. The relay of phase 5 is another one, chosen by the page and not by the program | Proposed |
| D10 | And `eligian smoke` and `render`? | No channel: `send` does nothing and nothing arrives. A video and a determinism check must not depend on another window | Proposed |

## 5. Phases

Each phase is of use without the next.

### Phase 1: messages in Eligius

**Status: built on 2026-12-31, released as Eligius 4.13.0.** What came out different from the list below:

- The channel and the declarations are in the configuration (`messages`), not in the factory option, because the linter and the check on arrival need them. The option `messages` of `EngineFactory` only chooses the transport, or `false` for none. A configuration without `messages` cannot send: that is an error, not silence.
- D6: a seek does send a **kept** message. After a jump to question 3 the others have to show question 3 as well. Other messages stay home during a seek, as decided.
- The address of the page is not part of the channel name: two presentations on one channel usually have different addresses.
- The limits: 200 messages a second out, 10,000 characters per text, 10 warnings.
- The real browser (two windows, a late one, a seek, HTML in a message, an engine in a frame) was tried by hand; Eligius has no browser in its CI. The spec with a browser comes in phase 2, where Eligian has one.

1. The event `message` with the name of the message as its topic, and the operation `sendMessage`.
2. `EngineFactory` option `messages: { channel, transport? }`: an adapter that connects before `init()` and closes on `destroy()`. Without the option, `sendMessage` does nothing.
3. `kept`: on connecting, an engine asks for the kept messages, and each engine answers with those it sent last.
4. D4, D6 and D7. Lint rules: `sendMessage` without a name, an event action on `message` without a topic.
5. An operation `setElementText` for D5.
6. A minor version.

Exit: specs with two engines on a transport in memory (a message, a late window, a seek, a wrong message, `destroy()`), and one in a real browser with two windows.

### Phase 2: messages in Eligian

**Status: built on 2026-12-31, with the words of Q2.** On Eligius 4.13.0. What came out different from the list below:

- A message is a public member of its library, and a program knows about every message of a library that it imports something from. A message it ignores is then no mistake, and needs no warning on arrival.
- The bundle needs no option: a configuration with `messages` connects by itself. `render`, `look`, `a11y` and `smoke` switch it off.
- Two `eligian dev` commands have two ports, so two addresses, and a `BroadcastChannel` does not cross those. So `eligian dev` takes several programs, and its servers pass the messages on (`dev/message-relay.ts`: server-sent events and `POST`). Phase 5 can start from this.
- The question in the brief (I7) is only asked for a presentation with a presenter.
- The exit spec is `packages/cli/src/__tests__/live-quiz.spec.ts`: the example in a real browser, as bundles and with `eligian dev`.
- `sendMessage(…)` written as an operation still works and is not checked. `send` is the way.

1. Grammar: `message` in programs and libraries, `channel`, `send`, `on message`. The new words stay usable as names.
2. Checks: unknown message with a suggestion, wrong arguments, `send` without a `channel`, a message that is declared and never used, and D5.
3. Hover, completion, go to definition, rename, formatter, outline, syntax highlighting.
4. The bundle and `eligian dev` pass the option; nothing changes for a program without `channel`.
5. LANGUAGE_SPEC, the docs for agents, a question in the brief (`tree.ts`, `TREE_VERSION`), and `examples/live-quiz`.

Exit: the first half of the success criterion, in a spec with a real browser.

### Phase 3: messages while you make them

**Status: built on 2026-12-31.** What came out different from the list below:

- The relay of `eligian dev` moved to `packages/shared-utils` and also serves the previews and `eligian smoke`. A `BroadcastChannel` between webviews was not tried: it needs a VS Code with a window, and the relay works either way.
- `eligian smoke` got no option of its own: a scenario has a step `{ "message": "vote", "args": ["A"] }`, and a `seek` before it gives the time. So `eligian_smoke` and `eligian_verify` have it too, with their assertions.
- DevTools needs Eligius 4.14 (`services.messageObserver`) for what is sent and refused; what arrives was in its events already.
- Tried with the script and the page of the preview in Chromium, not in VS Code itself.

1. The preview in VS Code: two open previews hear each other. Webviews probably do not share a `BroadcastChannel`, so the extension passes the messages on; try this first.
2. A way to send a message by hand, to try `stage` without `phone`: in the preview, and as an option of `eligian smoke` that sends given messages at given times.
3. DevTools shows messages that are sent, received and dropped.

Exit: `examples/live-quiz` can be made and tried without leaving the editor.

### Phase 4: speaker view

**Status: built on 2026-12-31**, before phase 3. What came out different from the list below:

- The two windows talk over a `BroadcastChannel` of their own (`eligian-speaker:<directory>`), not over the messages of phase 1: those stay for programs, and a program without messages has a speaker view too.
- The stage only answers. The timers of a hidden page hardly run, but it does get messages, so it can say that it is hidden.
- *Next* goes on to the next timeline after the last stop of this one. A jump keeps a paused stage paused, and plays otherwise.
- A timeline of the arrow keys or the scrollbar has no seconds that mean anything: there the view leaves out the time that is left and the play button.
- Not tried: a real screen reader, two real screens, and a real presenter's remote (its keys are tested). axe-core finds nothing.

1. **Notes in the program**: `note "Ask who has used it"` at a time in a timeline, written like `mark`. A `note` emits nothing in the config, so it is not in a bundle by accident.
2. `eligian dev` serves `/speaker`: the notes, the clock, the time that is left, the next stop, and play, pause, next and back. Stops are the routes and marks of the timeline. *Open the stage* opens the second window.
3. The stage leads. The speaker view asks and shows what the stage reports, so that a reload of either does no harm. It uses the messages of phase 1 under names of its own, which a program cannot declare.
4. `--bundle --speaker` writes the speaker page beside the bundle, for a talk without the source. Its notes are then public to who has the address, and the command says so.

Exit: a talk from the slide deck example with two windows; reload each one halfway. Usable with the keyboard and a screen reader.

### Phase 5: phones on the same network

**Status: built on 2026-12-31**, needs Eligius 4.14.0. What came out different from the list below:

- Nothing marks the messages for the audience in the program. What the program of the phones itself sends is what a phone may send: `--bundle` writes that in `messages.json`. A `send` in a host module is not seen there, so it is refused, and the terminal says so.
- There are two servers. The stage and the page with the QR code are on `localhost`, so the one on the network has nothing of them.
- Messages of a phone go to the stage only, not to other phones. The server answers for the stage with the last `kept` messages, so no phone can.
- The speaker's phone gets the speaker view of phase 4 (`--speaker`), at a secret address of its own.
- The sender is one parameter more in a handler, `count(answer, sender)`. The server makes it from a cookie, so a phone that reloads stays the same one. The quiz uses it; it also worked with real pages before that change.
- Eligius exports the check of a message for a server (`eligius/messages`), so both sides have the same rules. The QR code is `uqr`, compiled into the CLI.
- Measured on one computer with 100 simulated phones and the stage in Chromium: all joined in 0.2 s; a question was on every phone in 60 ms; 100 votes at once were on the big screen in 50 ms; the server used 160 MB.
- **Not tried with a real phone or at a venue.** The pages ran in Chromium with the size of a phone, over the address on the network.

1. A command of its own, `eligian present <bundle>`: it serves **only the bundles** and the relay, never the sources, and listens on the network. `eligian dev` stays on `localhost` (G5).
2. A page to join, with a QR code and an address that is hard to guess.
3. Two roles: the speaker has a secret of its own; the audience can only send the messages that the program marks for it, so a phone in the room cannot stop the talk.
4. The relay checks as in D4, limits how much one phone can send, and joins again after a lost connection. Server-sent events and `POST`, no new dependency.
5. One vote per phone: every message from the relay has an anonymous number of its sender, only for this session.

Exit: the second half of the success criterion with a real phone, and a measurement with 100 simulated phones. A security review before the release.

### Later, if wanted

- A hosted relay for an audience anywhere: costs, abuse and privacy need decisions of their own.
- Several stages that show one presentation, such as a wall of screens.

## 6. Open questions

- **Q1 (before phase 4):** which first, the speaker view or phones? **Decided on 2026-12-31: the speaker view.** It needs no network and no security review, and you use it in every talk.
- **Q2 (phase 2):** the words `message`, `channel`, `send` and `kept`. **Decided on 2026-12-31: these words.**
- **Q3 (phase 4):** notes in the program or in a file beside it? **Decided on 2026-12-31: in the program**, as a `note` in a timeline. There they move along when you change a time.

## 7. Risks

- **A hidden window stops.** Browsers slow down or stop animation in a tab that is not visible, and with it a `raf` timeline. Two windows on two screens are fine; a stage behind another window may not be. The speaker view has to say when the stage no longer answers. The speaker view says it when the stage is hidden or does not answer. Not measured: a headless browser does not show it.
- **Two programs that answer each other for ever.** Eligian can warn when `on message a` sends `b` and `on message b` sends `a` within one program, but not across programs. The adapter needs a limit per second.
- **Everyone on the same address shares the channel.** Two talks with the same `channel` name in one browser hear each other. Phase 1 has to decide whether the address of the page is part of the name.
- **Networks at venues** often keep devices apart, and then phase 5 does not work there. That is the real reason for a hosted relay; try it at a venue before promising it.
- **An old phone page with a new stage.** D4 drops what does not fit, so both have to come from one build.

## 8. Size

Phase 1 is small to medium, phase 2 is the largest (about spec 057, interactions), phases 3 and 4 are medium, and phase 5 is medium with the most risk. Phases 1 and 2 need an Eligius release between them. No agents or workflows are needed.

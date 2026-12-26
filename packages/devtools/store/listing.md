# Store listing

What the stores ask for, to paste into their dashboards. Firefox gets its texts from [amo.json](amo.json) with every version; Chrome and Edge only take them by hand.

The name and the short description come from the package (`wxt.config.ts`, `package.json`).

## Description (Chrome, Edge)

Eligius DevTools adds a panel to the developer tools of your browser, for presentations that run on Eligius, such as those written in Eligian.

• Timelines: every timeline with its actions and routes. The running actions are lit. Drag the playhead, or step to the next start, end or route.
• Element history: choose an element of the page and see which operations worked on it, and what each one changed.
• Operations: record what every operation gets and leaves behind. A failed one shows its error, and which operation took its element away.
• Seek check: compare the page after a jump with the page after playing, and see which operation makes the difference.
• Events: what the presentation broadcasts, with arguments and position.
• To the source: on a page of "eligian dev", every action and operation links to its line in your editor.

It works at once on localhost. On any other site you press "Reload with DevTools", for that one page load.

It needs Eligius 4.8 or later in the page. It has no permissions, collects nothing and sends nothing anywhere.

Eligius and Eligian are open source: https://eligian.dev

## Fields

| Field | Text |
|---|---|
| Category | Developer tools |
| Language | English |
| Website | https://eligian.dev/devtools/ |
| Support | https://github.com/rolandzwaga/eligian/issues |
| Privacy policy | https://eligian.dev/devtools/#privacy |
| Images | `logo-300.png` (Edge), `screenshot-*.png` (1280×800) |

## Privacy tab (Chrome, Edge)

**Single purpose.** Inspecting presentations that run on the Eligius library, in the browser's developer tools.

**Host access (content script on localhost and 127.0.0.1).** The library looks for the tool in a variable of the page when a presentation starts, so the script has to be there before the page's own scripts. It runs on the addresses where people develop on their own computer, and nowhere else. It does nothing until the panel is open.

**Remote code.** No. All code is in the package.

**Data use.** None of the categories. Certify all three statements: no sale, no use apart from the single purpose, no use for credit.

## Notes for the reviewers

[review-notes.txt](review-notes.txt). The action sends them to Edge and Firefox with every version. For Chrome they go in the tab *Test instructions*, by hand.

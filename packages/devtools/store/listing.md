# Store listing

What the stores ask for, to paste into their dashboards. Firefox gets its texts from [amo.json](amo.json) with every version; Chrome and Edge only take them by hand.

The name and the short description come from the package (`wxt.config.ts`, `package.json`).

## Description (Chrome, Edge)

Find out why your Eligius or Eligian presentation doesn't do what you expected, and which operation is responsible.

The browser's own developer tools show you the page as it is now. They can't tell you which part of your presentation made it that way. Eligius DevTools can. Install it if you make presentations with Eligius or Eligian and want answers to questions like these:

• Why does this element look wrong, or not show at all?
• Why did this operation fail?
• Why is the page different when I jump to a moment instead of playing to it?
• What is running right now, and what comes next?

It adds an "Eligius" panel to the developer tools, where you can follow, pause and step through your presentation. On a page of "eligian dev", it takes you from an operation straight to the line you wrote.

WHAT YOU CAN DO

• Timelines: see every timeline with its actions and routes, and which actions are running. Drag the playhead, or step to the next start, end or route.
• Operations: record every operation with its data before and after. A failed one shows its error and, if there was no selected element, the operation that took it away.
• Element history: choose an element of the page and see which operations worked on it, and what each one changed.
• Seek check: compare the page after a jump to a position with the page after playing to it, and see which operation makes the difference.
• Events: follow what the presentation broadcasts, with arguments and position, and filter the list.
• Links to your source: on a page of "eligian dev", actions and operations link to their line in your .eligian file.

HOW TO START

1. Open a presentation and press F12.
2. Choose the "Eligius" panel. It can be behind the » button.
3. On localhost it works at once. On any other site, press "Reload with DevTools". That works for one page load.

The presentation must use Eligius 4.8 or later. If yours was built with an older version, build it again first.

PRIVACY

The extension collects nothing and sends nothing anywhere. By itself it only runs on localhost and 127.0.0.1.

Eligius and Eligian are open source: https://eligian.dev

## Fields

| Field | Text |
|---|---|
| Category | Developer tools |
| Language | English |
| Website | https://eligian.dev/devtools/ |
| Support | https://github.com/rolandzwaga/eligian/issues |
| Privacy policy | https://eligian.dev/devtools/#privacy |
| Images | `../public/icon/128.png` (Chrome), `logo-300.png` (Edge), `promo-440x280.png` (Chrome and Edge, the small promo tile), `promo-1400x560.png` (Chrome, the marquee; Edge, the large tile), `screenshot-*.png` (1280×800) |

## Privacy tab (Chrome, Edge)

**Single purpose.** Inspecting presentations that run on the Eligius library, in the browser's developer tools.

**Host access (content script on localhost and 127.0.0.1).** The library looks for the tool in a variable of the page when a presentation starts, so the script has to be there before the page's own scripts. It runs on the addresses where people develop on their own computer, and nowhere else. It does nothing until the panel is open.

**Remote code.** No. All code is in the package.

**Data use.** None of the categories. Certify all three statements: no sale, no use apart from the single purpose, no use for credit.

## Notes for the reviewers

[review-notes.txt](review-notes.txt). The action sends them to Edge and Firefox with every version. For Chrome they go in the tab *Test instructions*, by hand.

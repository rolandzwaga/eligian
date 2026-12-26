# Privacy

Eligius DevTools collects nothing and sends nothing anywhere. It has no server, no analytics and no account.

- **What it reads.** The presentation in the page you inspect: its timelines, events, operations, and the elements they change or that you check. It reads them only while its panel or its tab in the Elements panel is open, and shows them to you there.
- **What it keeps.** In the extension: which editor the source links open. In the page's session storage, while the tool is open: that it is open, and whether you are recording, so that both go on after a reload; and during a seek check what the next page load has to look at. It removes them when you close the tool, and the browser does when you close the tab.
- **Where it runs.** On `localhost` and `127.0.0.1` it is there from the start. On any other site only after you press *Reload with DevTools*, *Reload and record* or the *Check* of the seek check, and only for the page loads that these make.
- **What it asks for.** No permissions, and access to `localhost` and `127.0.0.1` only.

On a page of `eligian dev` it asks that same server, on your computer, where the program is written, for the links to the source.

Questions: [github.com/rolandzwaga/eligian/issues](https://github.com/rolandzwaga/eligian/issues). Last changed on 26 December 2026.

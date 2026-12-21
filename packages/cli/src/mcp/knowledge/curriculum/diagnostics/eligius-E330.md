---
code: eligius-E330
---

**Cause:** Eligius' lint of the compiled configuration: `navigateToRoute` names a route that the configuration's `routes` do not have; the message suggests close names when there are any. The routes are the program's `route "<name>" at <time>` declarations; Eligian has no verb that navigates to one yet. **Fix:** switch timelines with the `navigate` interactions (`on click "#next" navigate "Chapter 2"`) instead of `navigateToRoute`.

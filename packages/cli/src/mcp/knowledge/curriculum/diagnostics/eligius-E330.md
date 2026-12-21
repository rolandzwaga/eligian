---
code: eligius-E330
---

**Cause:** Eligius' lint of the compiled configuration: `navigateToRoute` names a route that the configuration's `routes` do not have; the message suggests close names when there are any. An Eligian program declares no routes yet, so every literal route name is reported. **Fix:** switch timelines with the `navigate` interactions (`on click "#next" navigate "Chapter 2"`) instead of `navigateToRoute`.

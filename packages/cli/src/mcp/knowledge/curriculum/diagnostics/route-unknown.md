---
code: route-unknown
---

**Cause:** an error: `navigate to route "<name>"` or `navigateToRoute("<name>")` names a route that no `route "<name>" at <time>` of the program declares. Names are matched exactly. The name may be a literal, a constant, or one inside a library action that the program reaches. **Fix:** use a declared route name (the message suggests close ones), or declare the route in a timeline body: `route "chapter-2" at 12s`. See `map-routes`.

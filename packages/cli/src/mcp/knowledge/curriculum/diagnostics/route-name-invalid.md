---
code: route-name-invalid
---

**Cause:** an error: a route name (`route "<name>" at …`) does not match Eligius' rule `/^[A-Za-z0-9][A-Za-z0-9._~-]*$/`. A name stands unencoded in the URL hash (`#/<name>`), so it may hold only letters, digits, `.`, `_`, `~` and `-`, and must start with a letter or digit: no spaces, slashes or empty names. **Fix:** rename the route, for example `route "chapter-2" at …` instead of `route "chapter 2" at …`; put the readable title in `label "Chapter 2"`. See `map-routes`.

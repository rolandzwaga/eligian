---
code: route-menu-unknown-route
---

**Cause:** a warning: the program attaches a `NavigationController`, and an element of its layout has a `data-route` that names no route of the program. The names are compared as written, spaces and case included. The program still compiles, but the controller fails at runtime when it is attached, so there is no menu. **Fix:** correct the attribute to one of the known routes in the message, for example `data-route="intro"`, or declare the route in a timeline body: `route "<name>" at <time>`. An `unlisted` route may be named too. See `map-routes`.

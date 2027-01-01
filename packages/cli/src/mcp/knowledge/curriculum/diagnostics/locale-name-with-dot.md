---
code: locale-name-with-dot
---

**Cause:** a warning: a name in the locales file has a dot in it (`"nav.home": "Home"`). Eligius splits a translation key at its dots and looks for nested names, so it never finds this text, and the element stays empty. The name does not count as a key: its use gives `unknown_label_id`. **Fix:** nest it, in every language: `{ "nav": { "home": "Home" } }`. The key in the program stays `nav.home`.

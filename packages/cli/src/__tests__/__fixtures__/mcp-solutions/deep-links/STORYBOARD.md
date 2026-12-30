# Storyboard: Brewing coffee at home

- audience: home coffee drinkers, desktop and phone
- provider: raf (no media; the chapters are timed text)
- languages: none
- assets: none
- host module: none

Every view is a route, so it has a link of its own: `hub`, `grind`, `brew`, `taste`, each at 0s of its timeline. A chapter's title and text start at 0s, so its link opens on them.

## view Hub (container #stage)

enter: show #hub, focus #hub-title, announce "Three chapters", make #chapters the route menu (its buttons go to their chapter and play it)
leave: hide #hub, remove the route menu

## view Grind (container #stage)

enter: show #grind, focus #grind-title, announce "Chapter 1 of 3", wire #back-grind and Space
leave: hide #grind, remove the #back-grind listener and the key

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Grind | 0 | 8 | #grind-title | addClass is-visible | removeClass is-visible |
| Grind | 0 | 8 | #grind-text | addClass is-visible | removeClass is-visible |
| Grind | 3 | 8 | #grind-tip | addClass is-visible | removeClass is-visible |

## view Brew (container #stage)

enter: show #brew, focus #brew-title, announce "Chapter 2 of 3", wire #back-brew and Space
leave: hide #brew, remove the #back-brew listener and the key

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Brew | 0 | 8 | #brew-title | addClass is-visible | removeClass is-visible |
| Brew | 0 | 8 | #brew-text | addClass is-visible | removeClass is-visible |
| Brew | 3 | 8 | #brew-tip | addClass is-visible | removeClass is-visible |

## view Taste (container #stage)

enter: show #taste, focus #taste-title, announce "Chapter 3 of 3", wire #back-taste and Space
leave: hide #taste, remove the #back-taste listener and the key

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Taste | 0 | 8 | #taste-title | addClass is-visible | removeClass is-visible |
| Taste | 0 | 8 | #taste-text | addClass is-visible | removeClass is-visible |
| Taste | 3 | 8 | #taste-tip | addClass is-visible | removeClass is-visible |

## interactions

| trigger | target | verb | timeline |
| --- | --- | --- | --- |
| click #to-grind | Grind | navigate | Hub |
| click #to-brew | Brew | navigate | Hub |
| click #to-taste | Taste | navigate | Hub |
| click #back-grind | Hub | navigate | Grind |
| click #back-brew | Hub | navigate | Brew |
| click #back-taste | Hub | navigate | Taste |
| key Space | - | toggle | Grind |
| key Space | - | toggle | Brew |
| key Space | - | toggle | Taste |

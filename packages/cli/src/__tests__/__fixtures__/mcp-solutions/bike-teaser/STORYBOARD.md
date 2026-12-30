# Storyboard: Bike-sharing teaser

- audience: visitors of the page, desktop and phone
- provider: raf (no media; the screens are timed text)
- languages: none
- assets: none
- host module: none

`#pause` and `#next` are outside the screens. A `PlayToggleController` in `init` makes `#pause` play and pause.

## view Ride (container #stage)

enter: show #ride, focus #ride-title, announce "Screen 1 of 3", wire #next
leave: hide #ride, remove the #next listener

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Ride | 1 | open | #ride-fact-1 | addClass is-visible | removeClass is-visible |
| Ride | 3 | open | #ride-fact-2 | addClass is-visible | removeClass is-visible |

## view Save (container #stage)

enter: show #save, focus #save-title, announce "Screen 2 of 3", wire #next
leave: hide #save, remove the #next listener

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Save | 1 | open | #save-fact-1 | addClass is-visible | removeClass is-visible |
| Save | 3 | open | #save-fact-2 | addClass is-visible | removeClass is-visible |

## view Join (container #stage)

enter: show #join, focus #join-title, announce "Screen 3 of 3", wire #next
leave: hide #join, remove the #next listener

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| Join | 1 | open | #join-fact-1 | addClass is-visible | removeClass is-visible |
| Join | 3 | open | #join-fact-2 | addClass is-visible | removeClass is-visible |

## interactions

| trigger | target | verb | timeline |
| --- | --- | --- | --- |
| click #next | Save | navigate | Ride |
| click #next | Join | navigate | Save |
| click #next | Ride | navigate | Join |

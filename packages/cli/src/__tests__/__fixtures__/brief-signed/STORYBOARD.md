# Storyboard

- audience: the test
- provider: raf, video
- languages: en-US (default), nl-NL
- assets: media/hero.png, media/demo.mp4
- host module: none

## view intro (container #stage)

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| intro | 0 | 4 | #title-0 | addClass is-visible | removeClass is-visible |
| intro | 2 | 4 | #text-0 | addClass is-visible | removeClass is-visible |

## view demo (container #stage)

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| demo | 0 | 4 | #title-1 | addClass is-visible | removeClass is-visible |
| demo | 2 | 4 | #text-1 | addClass is-visible | removeClass is-visible |

## view signup (container #stage)

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| signup | 0 | 4 | #title-2 | addClass is-visible | removeClass is-visible |
| signup | 2 | 4 | #text-2 | addClass is-visible | removeClass is-visible |

## interactions

| trigger | target | verb | timeline |
| --- | --- | --- | --- |
| the Next button or the right arrow key | demo | navigate | intro |
| the Next button or the right arrow key | signup | navigate | demo |
| the Start over button | intro | navigate | signup |
| the left arrow key | intro | navigate | demo |
| the left arrow key | demo | navigate | signup |
| key ArrowRight | - | run | intro |
| key ArrowLeft | - | run | intro |
| key Space | - | run | intro |
| click #play | - | toggle | intro |
| click #react-0 | - | run | intro |
| click #react-1 | - | run | demo |
| click #react-2 | - | run | signup |

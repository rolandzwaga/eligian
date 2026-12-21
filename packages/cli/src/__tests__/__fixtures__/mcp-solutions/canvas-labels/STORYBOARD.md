# Storyboard: Globe

- audience: visitors of the globe page, desktop
- provider: raf (no media; the turn is timed)
- languages: none
- assets: none
- host module: host.ts, the canvas 2D renderer Globe (contextType '2d', parameter rotation, named anchor ISS)

## init

attach the CanvasController to #globe with the renderer Globe, target name globe; pin #label-iss to the anchor ISS of globe (PinnedLabelController)

## view globe (container #globe)

| timeline | start | end | selector | change | end-block |
| --- | --- | --- | --- | --- | --- |
| globe | 0 | 10 | #globe | animateParameter globe rotation 0 to 360 | |

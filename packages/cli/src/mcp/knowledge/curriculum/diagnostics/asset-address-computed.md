---
code: asset-address-computed
---

**Cause:** a review warning: the address of a picture, video or sound is put together while the presentation plays, such as `"./img/" + name + ".png"`. The bundler copies the files whose address it can read, so this one is missing from a bundle, from `eligian dev` and from the preview. **Fix:** write whole addresses in the program: pass one as the argument (`showPhoto("./img/harbour.png")`), or loop over a list of them:

```
const photos = ["./img/harbour.png", "./img/mill.png"]

for (photo in @photos) { setElementAttributes({ src: @@photo }) }
```

---
code: asset-file-missing
---

**Cause:** a review warning: a picture, video or sound of the layout or of an operation (`setElementAttributes({ src: "./photo.png" })`, an argument, a `url()` in `setStyle`), or the file of a `loadJson`, does not exist. The message gives the absolute path: these addresses are relative to the directory of the `.eligian` file. The place stays empty when the presentation plays; without a file of the layout or of `loadJson`, `--bundle` fails. **Fix:** put the file at that path, or correct the address. It is a URL, so write `%`, `?` or `#` in a file name as `%25`, `%3F` or `%23`. For the `from` of a timeline see `media-file-missing`.

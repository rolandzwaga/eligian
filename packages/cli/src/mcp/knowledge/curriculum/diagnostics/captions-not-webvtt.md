---
code: captions-not-webvtt
---

**Cause:** a review warning: a file of the `captions` block does not start with the line `WEBVTT`, so no browser shows it. Mostly it is an SRT file. **Fix:** convert it to WebVTT: put `WEBVTT` and an empty line at the top, and write the times with a point (`00:00:01.000 --> 00:00:04.000`) where SRT has a comma. Name it `.vtt`.

/**
 * RGBA pixels as I420, the layout video encoders work with: brightness per pixel, colour per four.
 *
 * In BT.709 with the limited range (16 to 235), as players expect of a video. Chrome's own
 * conversion gives the full range, which some players show with the wrong contrast.
 */
export function rgbaToI420(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const pixels = width * height;
  const out = new Uint8Array(pixels + pixels / 2);
  for (let pixel = 0, i = 0; pixel < pixels; pixel++, i += 4) {
    // The factors are those of BT.709, times 219 / 255
    out[pixel] = 16.5 + 0.182586 * rgba[i] + 0.614231 * rgba[i + 1] + 0.062007 * rgba[i + 2];
  }
  const row = width * 4;
  let u = pixels;
  let v = pixels + pixels / 4;
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const a = (y * width + x) * 4;
      const c = a + row;
      const red = (rgba[a] + rgba[a + 4] + rgba[c] + rgba[c + 4]) / 4;
      const green = (rgba[a + 1] + rgba[a + 5] + rgba[c + 1] + rgba[c + 5]) / 4;
      const blue = (rgba[a + 2] + rgba[a + 6] + rgba[c + 2] + rgba[c + 6]) / 4;
      // Times 224 / 255
      out[u++] = 128.5 - 0.100644 * red - 0.338572 * green + 0.439216 * blue;
      out[v++] = 128.5 + 0.439216 * red - 0.398942 * green - 0.040274 * blue;
    }
  }
  return out;
}

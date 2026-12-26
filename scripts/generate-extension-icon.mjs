// Writes the icons of the two extensions: packages/extension/resources/icon.png
// for the Marketplace (a PNG of at least 128x128 px; the Marketplace refuses
// SVG), and those of the DevTools for the browsers and their stores. Three
// timeline bars and a playhead on a dark rounded square, the motif of
// resources/timeline.svg.
// No image library: shapes are sampled 4x4 per pixel and written with zlib.
//
//   node scripts/generate-extension-icon.mjs
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

/** The size the shapes are drawn in */
const SIZE = 256;
const SAMPLES = 4;

const hex = h => [1, 3, 5].map(i => Number.parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

const inRoundedRect = (x, y, { x0, y0, x1, y1, r }) => {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r);
  const cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const inCircle = (x, y, { cx, cy, r }) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

const top = hex('#3730a3');
const bottom = hex('#1e1b4b');
/** Painted in order, the last on top */
const shapes = [
  { color: hex('#a5b4fc'), test: (x, y) => inRoundedRect(x, y, { x0: 40, y0: 64, x1: 150, y1: 98, r: 14 }) },
  { color: hex('#f9a8d4'), test: (x, y) => inRoundedRect(x, y, { x0: 96, y0: 111, x1: 216, y1: 145, r: 14 }) },
  { color: hex('#67e8f9'), test: (x, y) => inRoundedRect(x, y, { x0: 64, y0: 158, x1: 176, y1: 192, r: 14 }) },
  { color: hex('#fbbf24'), test: (x, y) => inRoundedRect(x, y, { x0: 124, y0: 44, x1: 132, y1: 212, r: 4 }) },
  { color: hex('#fbbf24'), test: (x, y) => inCircle(x, y, { cx: 128, cy: 44, r: 11 }) },
];
const background = { x0: 0, y0: 0, x1: SIZE, y1: SIZE, r: 48 };

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buffer => {
  let c = 0xffffffff;
  for (const byte of buffer) c = crcTable[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
};

/** How far a point is outside the background */
function distanceOutside(x, y) {
  const { x0, y0, x1, y1, r } = background;
  const dx = Math.max(x0 + r - x, 0, x - (x1 - r));
  const dy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return Math.max(0, Math.hypot(dx, dy) - r);
}

/**
 * @param size pixels of the image, both ways
 * @param padding pixels on each side that the artwork leaves free, with a soft
 *   white glow in them that keeps the dark square visible on a dark page
 */
function icon(size, padding = 0) {
  const scale = SIZE / (size - 2 * padding);
  const glowWidth = padding * 0.6 * scale;
  const rgba = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      const sum = [0, 0, 0];
      let covered = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const x = (px + (sx + 0.5) / SAMPLES - padding) * scale;
          const y = (py + (sy + 0.5) / SAMPLES - padding) * scale;
          if (!inRoundedRect(x, y, background)) continue;
          let color = mix(top, bottom, y / SIZE);
          for (const shape of shapes) {
            if (shape.test(x, y)) color = shape.color;
          }
          for (let i = 0; i < 3; i++) sum[i] += color[i];
          covered++;
        }
      }
      const at = (py * size + px) * 4;
      for (let i = 0; i < 3; i++) rgba[at + i] = covered ? Math.round(sum[i] / covered) : 0;
      const alpha = covered / (SAMPLES * SAMPLES);
      rgba[at + 3] = Math.round(alpha * 255);
      if (padding > 0 && alpha < 1) {
        const away = distanceOutside((px + 0.5 - padding) * scale, (py + 0.5 - padding) * scale);
        const glow = 0.45 * Math.max(0, 1 - away / glowWidth) ** 2 * (1 - alpha);
        const total = alpha + glow;
        for (let i = 0; i < 3 && total > 0; i++) {
          rgba[at + i] = Math.round((rgba[at + i] * alpha + 255 * glow) / total);
        }
        rgba[at + 3] = Math.round(total * 255);
      }
    }
  }

  return png(size, size, rgba, 4);
}

/** @param channels 4 with transparency, 3 without */
function png(width, height, pixels, channels) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = channels === 4 ? 6 : 2; // RGBA or RGB
  const stride = width * channels;
  const rows = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    rows[y * (stride + 1)] = 0; // no filter
    pixels.copy(rows, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/**
 * A promo tile of the Chrome Web Store: a timeline, and a lens that shows what runs at the
 * playhead. Without text and transparency, as the store asks. It is drawn for 440x280; a wider
 * one shows more of the timeline on both sides.
 */
function promoTile(width, height) {
  const scale = height / 280;
  const left = (width / scale - 440) / 2;
  const lanes = [
    { y: 34, color: hex('#a5b4fc'), bars: [[-150, -52], [-38, 92], [106, 246], [260, 488], [502, 590]] },
    { y: 80, color: hex('#f9a8d4'), bars: [[-108, 22], [36, 166], [180, 330], [344, 400], [454, 590]] },
    { y: 126, color: hex('#67e8f9'), bars: [[-150, -84], [-70, 60], [74, 254], [268, 474]] },
    { y: 172, color: hex('#6ee7b7'), bars: [[-128, -24], [60, 184], [198, 372], [456, 552]] },
    { y: 218, color: hex('#a5b4fc'), bars: [[-60, 120], [134, 246], [260, 512], [526, 590]] },
  ];
  const playhead = 220;
  const lens = { cx: playhead, cy: 137, r: 84 };
  const zoom = 1.25;
  const gold = hex('#fbbf24');
  const white = hex('#f5f3ff');
  const night = hex('#1e1b4b');

  const scene = (x, y, inLens) => {
    if (Math.abs(x - playhead) <= 2.5 || inCircle(x, y, { cx: playhead, cy: 14, r: 8 })) return gold;
    const ground = mix(hex('#4f46e5'), night, Math.min(1, Math.max(0, (x + y * 1.6) / 900)));
    for (const lane of lanes) {
      for (const [x0, x1] of lane.bars) {
        if (!inRoundedRect(x, y, { x0, y0: lane.y, x1, y1: lane.y + 30, r: 11 })) continue;
        const runs = x0 <= playhead && playhead <= x1;
        // Outside the lens the bars lie in the background
        return runs ? mix(ground, lane.color, inLens ? 1 : 0.62) : mix(ground, lane.color, 0.24);
      }
    }
    return inLens ? mix(ground, night, 0.45) : ground;
  };
  /** The handle goes from the ring to the lower right */
  const onHandle = (x, y) => {
    const along = (x - lens.cx + y - lens.cy) / Math.SQRT2;
    const across = (x - lens.cx - (y - lens.cy)) / Math.SQRT2;
    return along > lens.r && inRoundedRect(along, across, { x0: lens.r, y0: -10, x1: lens.r + 78, y1: 10, r: 10 });
  };
  const colorAt = (x, y) => {
    const away = Math.hypot(x - lens.cx, y - lens.cy);
    if (away <= lens.r) {
      return scene(lens.cx + (x - lens.cx) / zoom, lens.cy + (y - lens.cy) / zoom, true);
    }
    if (away <= lens.r + 9 || onHandle(x, y)) return white;
    const shadow = 0.5 * Math.max(0, 1 - (away - lens.r - 9) / 22);
    return mix(scene(x, y, false), night, shadow);
  };

  const pixels = Buffer.alloc(width * height * 3);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const sum = [0, 0, 0];
      for (let sample = 0; sample < SAMPLES * SAMPLES; sample++) {
        const x = (px + ((sample % SAMPLES) + 0.5) / SAMPLES) / scale - left;
        const y = (py + (Math.floor(sample / SAMPLES) + 0.5) / SAMPLES) / scale;
        const color = colorAt(x, y);
        for (let i = 0; i < 3; i++) sum[i] += color[i];
      }
      for (let i = 0; i < 3; i++) {
        pixels[(py * width + px) * 3 + i] = Math.round(sum[i] / (SAMPLES * SAMPLES));
      }
    }
  }
  return png(width, height, pixels, 3);
}

const packages = new URL('../packages/', import.meta.url);
const files = [
  ['extension/resources/icon.png', 256],
  // WXT puts these in the manifest. The Chrome Web Store wants the one of 128 pixels to
  // have artwork of 96x96 with 16 transparent pixels around it
  ...[16, 32, 48].map(size => [`devtools/public/icon/${size}.png`, size]),
  ['devtools/public/icon/128.png', 128, 16],
  // Edge Add-ons asks for this one apart from the package
  ['devtools/store/logo-300.png', 300],
];
for (const [file, size, padding] of files) {
  const out = new URL(file, packages);
  mkdirSync(new URL('.', out), { recursive: true });
  const image = icon(size, padding);
  writeFileSync(out, image);
  console.log(`Wrote ${file} (${size}x${size}, ${image.length} bytes)`);
}
// The small one and the marquee
for (const [width, height] of [[440, 280], [1400, 560]]) {
  const file = `devtools/store/promo-${width}x${height}.png`;
  const image = promoTile(width, height);
  writeFileSync(new URL(file, packages), image);
  console.log(`Wrote ${file} (${width}x${height}, ${image.length} bytes)`);
}

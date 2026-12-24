/**
 * The length of media files, from files built here byte by byte (the headers
 * that hold the length, and no picture or sound), and the marks and routes
 * checked against it.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { URI } from 'langium';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createTestContext, type TestContext } from '../../__tests__/test-helpers.js';
import { messageText } from '../diagnostic-message.js';
import { readMediaLength } from '../media-length.js';

const u32 = (value: number) => {
  const bytes = Buffer.alloc(4);
  bytes.writeUInt32BE(value);
  return bytes;
};
const box = (type: string, ...content: Buffer[]) => {
  const body = Buffer.concat(content);
  return Buffer.concat([u32(body.length + 8), Buffer.from(type), body]);
};
/** An MP4 of `seconds`: `ftyp`, the pictures, then `moov` with `mvhd`. */
const mp4 = (seconds: number, version = 0) => {
  const header =
    version === 0
      ? [u32(0), u32(0), u32(0), u32(600), u32(seconds * 600)]
      : [u32(0x01000000), Buffer.alloc(16), u32(600), u32(0), u32(seconds * 600)];
  return Buffer.concat([
    box('ftyp', Buffer.from('isom'), u32(0)),
    box('mdat', Buffer.alloc(100)),
    box('moov', box('udta'), box('mvhd', ...header, Buffer.alloc(80))),
  ]);
};
const wav = (seconds: number) => {
  const bytes = Buffer.alloc(44 + seconds * 8000);
  bytes.write('RIFF', 0);
  bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16);
  bytes.writeUInt32LE(8000, 28);
  bytes.write('data', 36);
  bytes.writeUInt32LE(seconds * 8000, 40);
  return bytes;
};
const element = (id: number[], content: Buffer, size = 0x80 | content.length) =>
  Buffer.concat([Buffer.from([...id, size]), content]);
/** A WebM; without `seconds` it is one that does not say its length. */
const webm = (seconds?: number) => {
  const duration = Buffer.alloc(8);
  duration.writeDoubleBE((seconds ?? 0) * 1000);
  const info = Buffer.concat([
    element([0x2a, 0xd7, 0xb1], Buffer.from([0x0f, 0x42, 0x40])),
    ...(seconds === undefined ? [] : [element([0x44, 0x89], duration)]),
  ]);
  return Buffer.concat([
    element([0x1a, 0x45, 0xdf, 0xa3], Buffer.alloc(5)),
    // A segment of unknown size, as a recorder writes it
    element([0x18, 0x53, 0x80, 0x67], element([0x15, 0x49, 0xa9, 0x66], info), 0xff),
  ]);
};
/** 128 kbit/s, 44.1 kHz: frames of 417 bytes and 1152 samples. */
const mp3Frames = (count: number) => {
  const frame = Buffer.alloc(417);
  frame.writeUInt32BE(0xfffb9000);
  return Buffer.concat(Array.from({ length: count }, () => frame));
};
const mp3 = (frames: number, info?: number) => {
  const sound = mp3Frames(frames);
  if (info !== undefined) {
    sound.write('Info', 36);
    sound.writeUInt32BE(1, 40);
    sound.writeUInt32BE(info, 44);
  }
  const tag = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 1, 2]); // 130 bytes of ID3
  return Buffer.concat([tag, Buffer.alloc(130), sound]);
};
const FRAME_SECONDS = 1152 / 44100;

describe('media length', () => {
  let dir: string;
  let ctx: TestContext;

  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'eligian-media-'));
    ctx = createTestContext();
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const file = (name: string, bytes: Buffer) => {
    const at = path.join(dir, name);
    writeFileSync(at, bytes);
    return at;
  };

  test.each([
    ['an MP4', mp4(36), 36],
    ['an MP4 with 64-bit times', mp4(36, 1), 36],
    ['a WAV', wav(3), 3],
    ['a WebM', webm(12.5), 12.5],
    ['an MP3 that says its frames', mp3(3, 1000), 1000 * FRAME_SECONDS],
    ['an MP3 that does not', mp3(100), 100 * FRAME_SECONDS],
    [
      'an MP3 with a tag at the end',
      Buffer.concat([mp3(100), Buffer.from('TAG'), Buffer.alloc(1000)]),
      100 * FRAME_SECONDS,
    ],
  ])('%s', (_, bytes, seconds) => {
    expect(readMediaLength(file('a', bytes))).toBeCloseTo(seconds, 6);
  });

  test.each([
    ['a WebM without a length', webm()],
    ['a fragmented MP4 (length 0)', mp4(0)],
    ['a damaged MP3', Buffer.concat([mp3(100), Buffer.alloc(5000), mp3Frames(100)])],
    ['another kind of file', Buffer.from('not a media file at all')],
    ['an empty file', Buffer.alloc(0)],
    ['a file that ends in its header', mp4(36).subarray(0, 150)],
  ])('unknown: %s', (_, bytes) => {
    expect(readMediaLength(file('b', bytes))).toBeUndefined();
  });

  test('a missing file is unknown, and a new version of a file is read again', () => {
    expect(readMediaLength(path.join(dir, 'none.mp4'))).toBeUndefined();
    expect(readMediaLength(file('c.wav', wav(2)))).toBe(2);
    expect(readMediaLength(file('c.wav', wav(4)))).toBe(4);
  });

  describe('marks and routes of a video timeline', () => {
    async function errorsOf(source: string, body: string) {
      const code = `timeline "film" in "#stage" using video from "${source}" {
  route "home" at 0s
  at 0s..5s [ log("a") ]
  ${body}
}`;
      const document = await ctx.parse(code, {
        documentUri: URI.file(path.join(dir, 'main.eligian')).toString(),
        validation: true,
      });
      ctx.services.shared.workspace.LangiumDocuments.deleteDocument(document.uri);
      return (document.diagnostics ?? [])
        .filter(d => String(d.code).endsWith('-out-of-range'))
        .map(d => messageText(d.message));
    }

    beforeAll(() => {
      file('clip.mp4', mp4(36));
    });

    test('past the end of the clip is an error, past the events is not', async () => {
      expect(await errorsOf('./clip.mp4', 'mark late at 40s\n  mark fine at 35s')).toEqual([
        `Mark 'late' at 40s lies outside timeline "film": "./clip.mp4" is 36s long`,
      ]);
      expect(await errorsOf('./clip.mp4', 'route "late" at 40s\n  route "fine" at 36s')).toEqual([
        `Route 'late' at 40s lies outside timeline "film": "./clip.mp4" is 36s long`,
      ]);
    });

    test.each(['./none.mp4', 'https://example.com/clip.mp4'])('not checked: %s', async source => {
      expect(await errorsOf(source, 'mark late at 400s')).toEqual([]);
    });
  });
});

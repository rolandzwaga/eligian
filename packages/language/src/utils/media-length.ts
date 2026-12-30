/**
 * The length of a video or audio file, read from the file itself: MP4 / MOV /
 * M4A, WebM / MKV, MP3 and WAV. Undefined when the file is missing, is of
 * another kind, or does not say (a WebM of a browser's recorder, a fragmented
 * MP4): a length is never a guess, since errors are based on it.
 */
import { closeSync, fstatSync, openSync, readSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { isLocalAddress, splitAddress } from '@eligian/shared-utils';
import type { Timeline } from '../generated/ast.js';
import { resolveImportRelativePath } from './path-utils.js';

/** Bytes of an open file; short at its end. */
interface Source {
  readonly size: number;
  read(offset: number, length: number): Buffer;
}

const cache = new Map<string, { readonly stamp: string; readonly length: number | undefined }>();

/** The length in seconds of the file at `file`, kept until the file changes. */
export function readMediaLength(file: string): number | undefined {
  try {
    const { mtimeMs, size } = statSync(file);
    const stamp = `${mtimeMs}:${size}`;
    const known = cache.get(file);
    if (known?.stamp === stamp) return known.length;
    const length = measure(file);
    cache.set(file, { stamp, length });
    return length;
  } catch {
    return undefined; // missing or unreadable: `media-file-missing` reports it
  }
}

/** The length of the file a video or audio timeline plays. */
export function timelineMediaLength(timeline: Timeline): number | undefined {
  const uri = timeline.$container.$document?.uri;
  // A web address is not read
  if (uri?.scheme !== 'file' || !isLocalAddress(timeline.source)) return undefined;
  return readMediaLength(
    resolveImportRelativePath(splitAddress(timeline.source).file, path.dirname(uri.fsPath))
  );
}

function measure(file: string): number | undefined {
  const descriptor = openSync(file, 'r');
  try {
    const source: Source = {
      size: fstatSync(descriptor).size,
      read(offset, length) {
        const buffer = Buffer.alloc(length);
        return buffer.subarray(0, readSync(descriptor, buffer, 0, length, offset));
      },
    };
    const head = source.read(0, 12);
    const seconds =
      head.toString('latin1', 4, 8) === 'ftyp'
        ? mp4Length(source)
        : head.toString('latin1', 0, 4) === 'RIFF' && head.toString('latin1', 8, 12) === 'WAVE'
          ? wavLength(source)
          : head.length >= 4 && head.readUInt32BE(0) === EBML_HEADER
            ? webmLength(source)
            : mp3Length(source);
    return seconds !== undefined && Number.isFinite(seconds) && seconds > 0 ? seconds : undefined;
  } catch {
    return undefined; // a broken file
  } finally {
    closeSync(descriptor);
  }
}

/** `moov` / `mvhd`: a duration in units of a timescale. */
function mp4Length(source: Source): number | undefined {
  const find = (type: string, from: number, to: number) => {
    let at = from;
    while (at + 8 <= to) {
      const header = source.read(at, 16);
      let size = header.readUInt32BE(0);
      let content = at + 8;
      if (size === 1) {
        size = Number(header.readBigUInt64BE(8));
        content = at + 16;
      } else if (size === 0) {
        size = to - at;
      }
      if (size < 8) return undefined;
      if (header.toString('latin1', 4, 8) === type) return { from: content, to: at + size };
      at += size;
    }
    return undefined;
  };
  const movie = find('moov', 0, source.size);
  const header = movie && find('mvhd', movie.from, movie.to);
  if (!header) return undefined;
  const data = source.read(header.from, 32);
  // Version 1 has 64-bit times
  return data[0] === 1
    ? Number(data.readBigUInt64BE(24)) / data.readUInt32BE(20)
    : data.readUInt32BE(16) / data.readUInt32BE(12);
}

/** The size of the samples, at the byte rate of the format. */
function wavLength(source: Source): number | undefined {
  let byteRate = 0;
  let at = 12;
  while (at + 8 <= source.size) {
    const header = source.read(at, 8);
    const type = header.toString('latin1', 0, 4);
    const size = header.readUInt32LE(4);
    if (type === 'fmt ') byteRate = source.read(at + 8, 16).readUInt32LE(8);
    // A streamed file has a size past its end
    if (type === 'data') return Math.min(size, source.size - at - 8) / byteRate;
    at += 8 + size + (size % 2);
  }
  return undefined;
}

const EBML_HEADER = 0x1a45dfa3;
const SEGMENT = 0x18538067;
const INFO = 0x1549a966;
const CLUSTER = 0x1f43b675;
const TIMESTAMP_SCALE = 0x2ad7b1;
const DURATION = 0x4489;

/** `Segment` / `Info`: `Duration` in units of `TimestampScale` nanoseconds. */
function webmLength(source: Source): number | undefined {
  /** The element at `at`: its id, and where its content is. */
  const element = (at: number) => {
    const bytes = source.read(at, 12);
    if (bytes.length < 2) return undefined;
    const idLength = Math.clz32(bytes[0]) - 23;
    const sizeLength = Math.clz32(bytes[idLength]) - 23;
    if (idLength > 4 || sizeLength > 8) return undefined;
    let size = bytes[idLength] & (0xff >> sizeLength);
    let unknown = size === 0xff >> sizeLength;
    for (let i = 1; i < sizeLength; i++) {
      size = size * 256 + bytes[idLength + i];
      unknown &&= bytes[idLength + i] === 0xff;
    }
    const from = at + idLength + sizeLength;
    const to = unknown ? source.size : from + size;
    return { id: bytes.readUIntBE(0, idLength), from, to };
  };
  let scale = 1_000_000;
  let duration: number | undefined;
  let at = 0;
  let end = source.size;
  while (at < end) {
    const current = element(at);
    if (!current || current.id === CLUSTER) return undefined; // Info comes before the frames
    if (current.id === SEGMENT || current.id === INFO) {
      at = current.from;
      if (current.id === INFO) end = current.to;
      continue;
    }
    const size = current.to - current.from;
    if (current.id === TIMESTAMP_SCALE) scale = source.read(current.from, size).readUIntBE(0, size);
    if (current.id === DURATION) {
      const value = source.read(current.from, size);
      duration = size === 4 ? value.readFloatBE(0) : value.readDoubleBE(0);
    }
    at = current.to;
  }
  return duration === undefined ? undefined : (duration * scale) / 1e9;
}

const BITRATES = {
  // Layer III, kbit/s
  mpeg1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  mpeg2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
};
const SAMPLE_RATES = [44100, 48000, 32000];

/** The number of frames: from the encoder's Xing / Info / VBRI frame, else counted. */
function mp3Length(source: Source): number | undefined {
  const tag = source.read(0, 10);
  let at = 0;
  if (tag.toString('latin1', 0, 3) === 'ID3') {
    // A size of 7 bits per byte, and an optional footer
    at = 10 + ((tag[6] << 21) | (tag[7] << 14) | (tag[8] << 7) | tag[9]) + (tag[5] & 0x10 ? 10 : 0);
  }
  const data = source.read(at, Math.max(0, source.size - at));
  const first = mp3Frame(data, 0);
  // Two frames in a row: the bits of another kind of file can look like one
  if (!first || !mp3Frame(data, first.size)) return undefined;

  const count = (name: string, offset: number, framesAt: number) =>
    data.toString('latin1', offset, offset + 4) === name
      ? data.readUInt32BE(offset + framesAt)
      : undefined;
  const xing = 4 + first.sideInfo;
  const hasFrames = (data[xing + 7] & 1) === 1;
  const frames =
    (hasFrames ? (count('Xing', xing, 8) ?? count('Info', xing, 8)) : undefined) ??
    count('VBRI', 36, 14);
  if (frames !== undefined) return (frames * first.samples) / first.sampleRate;

  let seconds = 0;
  let offset = 0;
  for (let frame: Mp3Frame | undefined = first; frame; frame = mp3Frame(data, offset)) {
    seconds += frame.samples / frame.sampleRate;
    offset += frame.size;
  }
  // Up to the end, or a tag there; a damaged part would make the count too low
  const isWhole =
    offset + first.size >= data.length ||
    ['TAG', 'APE'].includes(data.toString('latin1', offset, offset + 3));
  return isWhole ? seconds : undefined;
}

type Mp3Frame = NonNullable<ReturnType<typeof mp3Frame>>;

function mp3Frame(data: Buffer, at: number) {
  if (at + 4 > data.length || data[at] !== 0xff || (data[at + 1] & 0xe0) !== 0xe0) return undefined;
  const version = (data[at + 1] >> 3) & 3; // 3: MPEG 1, 2: MPEG 2, 0: MPEG 2.5
  const layer = (data[at + 1] >> 1) & 3; // 1: Layer III
  const rate = SAMPLE_RATES[(data[at + 2] >> 2) & 3];
  const bitrate = BITRATES[version === 3 ? 'mpeg1' : 'mpeg2'][data[at + 2] >> 4];
  if (version === 1 || layer !== 1 || !rate || !bitrate) return undefined;
  const sampleRate = version === 3 ? rate : version === 2 ? rate / 2 : rate / 4;
  const samples = version === 3 ? 1152 : 576;
  const padding = (data[at + 2] >> 1) & 1;
  const isMono = data[at + 3] >> 6 === 3;
  return {
    size: Math.floor(((samples / 8) * bitrate * 1000) / sampleRate) + padding,
    samples,
    sampleRate,
    sideInfo: version === 3 ? (isMono ? 17 : 32) : isMono ? 9 : 17,
  };
}

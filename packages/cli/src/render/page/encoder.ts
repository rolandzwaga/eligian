/**
 * The tab in which `eligian render` makes the video: Chrome encodes (WebCodecs), Mediabunny writes
 * the MP4. Apart from the presentation, whose time stands still.
 *
 * Built as `dist/render-encoder.js`; `render.ts` calls it through `window.__eligianEncoder`. The
 * parts of the file go back as answers, so that a long video is never in memory as a whole.
 */
import {
  AudioBufferSource,
  type AudioCodec,
  canEncodeAudio,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  type StreamTargetChunk,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny';
import { rgbaToI420 } from './i420.js';
import type { SoundClip } from './media.js';
import { createMixer, type SoundMixer } from './sound.js';

export interface VideoShape {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly frames: number;
  /** The files that may be heard; undefined for a video without sound */
  readonly sources?: readonly string[];
}

/** A part of the file; a later one can replace bytes of an earlier one */
export interface FilePart {
  readonly position: number;
  readonly base64: string;
}

export interface EncoderAnswer {
  readonly parts: readonly FilePart[];
  /** What is missing in the sound, for the user */
  readonly problems: readonly string[];
}

export interface Encoder {
  readonly start: (shape: VideoShape) => Promise<EncoderAnswer>;
  /** Whether a PNG has the colour that covers the page before the first frame */
  readonly isCovered: (base64: string) => Promise<boolean>;
  /** The next frame, a PNG */
  readonly add: (base64: string) => Promise<EncoderAnswer>;
  /** The next stretch of sound: `clips` is what is heard from `from` up to `to`, in seconds */
  readonly addSound: (
    from: number,
    to: number,
    clips: readonly SoundClip[]
  ) => Promise<EncoderAnswer>;
  readonly finish: () => Promise<EncoderAnswer>;
}

/** `String.fromCharCode` takes a limited number of arguments */
const SLICE = 0x8000;

/** Samples in the smallest packet of the codecs: 10 ms of Opus at 48 kHz */
const PACKET_SAMPLES = 480;

/** Chrome has no AAC encoder on Linux; Opus in an MP4 plays in browsers, VLC and on the video sites */
async function soundCodec(sampleRate: number): Promise<AudioCodec | undefined> {
  for (const codec of ['aac', 'opus'] as const) {
    if (await canEncodeAudio(codec, { numberOfChannels: 2, sampleRate })) return codec;
  }
  return undefined;
}

function toBase64(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += SLICE) {
    text += String.fromCharCode(...bytes.subarray(i, i + SLICE));
  }
  return btoa(text);
}

function createEncoder(): Encoder {
  let shape: VideoShape;
  let source: VideoSampleSource;
  let output: Output;
  let context: OffscreenCanvasRenderingContext2D;
  let frame = 0;
  let parts: FilePart[] = [];
  let mixer: SoundMixer | undefined;
  let sound: AudioBufferSource | undefined;

  const answer = (...more: string[]): EncoderAnswer => {
    const taken = parts;
    parts = [];
    return { parts: taken, problems: [...(mixer?.takeProblems() ?? []), ...more] };
  };

  const draw = async (base64: string) => {
    const png = await (await fetch(`data:image/png;base64,${base64}`)).blob();
    const picture = await createImageBitmap(png);
    context.drawImage(picture, 0, 0);
    picture.close();
  };

  return {
    isCovered: async base64 => {
      await draw(base64);
      const [red, green, blue] = context.getImageData(shape.width / 2, shape.height / 2, 1, 1).data;
      return green > 200 && red < 50 && blue < 50;
    },
    start: async wanted => {
      shape = wanted;
      const { width, height, fps, frames } = shape;
      context = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
      source = new VideoSampleSource({
        codec: 'avc',
        quality: new Quality('very-high'),
        latencyMode: 'quality',
        keyFrameInterval: 2,
      });
      const writable = new WritableStream<StreamTargetChunk>({
        write: ({ data, position }) => void parts.push({ position, base64: toBase64(data) }),
      });
      output = new Output({
        // The index in front, so that a player on the web can start before it has the whole file
        format: new Mp4OutputFormat({ fastStart: 'reserve' }),
        target: new StreamTarget(writable, { chunked: true, chunkSize: 2 ** 20 }),
      });
      output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: frames });
      const problems: string[] = [];
      if (shape.sources) mixer = await createMixer(shape.sources);
      if (mixer?.rate) {
        const codec = await soundCodec(mixer.rate);
        if (codec) {
          sound = new AudioBufferSource({ codec, quality: new Quality({ bitrate: 192_000 }) });
          const samples = (frames / fps) * mixer.rate;
          output.addAudioTrack(sound, {
            maximumPacketCount: Math.ceil(samples / PACKET_SAMPLES) + 100,
          });
        }
        if (codec === undefined) {
          problems.push('this browser cannot encode sound: the video has none');
          mixer = undefined;
        }
        if (codec === 'opus') {
          problems.push(
            'this browser cannot encode AAC: the sound is Opus, which some players (QuickTime) do not play'
          );
        }
      }
      await output.start();
      return answer(...problems);
    },
    add: async base64 => {
      const { width, height, fps } = shape;
      await draw(base64);
      const { data } = context.getImageData(0, 0, width, height);
      const sample = new VideoSample(
        new VideoFrame(rgbaToI420(data, width, height), {
          format: 'I420',
          codedWidth: width,
          codedHeight: height,
          timestamp: Math.round((frame * 1e6) / fps),
          duration: Math.round(1e6 / fps),
          colorSpace: { matrix: 'bt709', primaries: 'bt709', transfer: 'bt709', fullRange: false },
        })
      );
      frame++;
      try {
        await source.add(sample);
      } finally {
        sample.close();
      }
      return answer();
    },
    addSound: async (from, to, clips) => {
      if (sound) await sound.add(await mixer!.mix(from, to, clips));
      else await mixer?.miss(clips);
      return answer();
    },
    finish: async () => {
      await output.finalize();
      return answer();
    },
  };
}

(window as Window & { __eligianEncoder?: Encoder }).__eligianEncoder = createEncoder();

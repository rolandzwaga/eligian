/**
 * The tab in which `eligian render` makes the video: Chrome encodes (WebCodecs), Mediabunny writes
 * the MP4. Apart from the presentation, whose time stands still.
 *
 * Built as `dist/render-encoder.js`; `render.ts` calls it through `window.__eligianEncoder`. The
 * parts of the file go back as answers, so that a long video is never in memory as a whole.
 */
import {
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  type StreamTargetChunk,
  VideoSample,
  VideoSampleSource,
} from 'mediabunny';
import { rgbaToI420 } from './i420.js';

export interface VideoShape {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly frames: number;
}

/** A part of the file; a later one can replace bytes of an earlier one */
export interface FilePart {
  readonly position: number;
  readonly base64: string;
}

export interface Encoder {
  readonly start: (shape: VideoShape) => Promise<FilePart[]>;
  /** The next frame, a PNG */
  readonly add: (base64: string) => Promise<FilePart[]>;
  readonly finish: () => Promise<FilePart[]>;
}

/** `String.fromCharCode` takes a limited number of arguments */
const SLICE = 0x8000;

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

  const takeParts = () => {
    const taken = parts;
    parts = [];
    return taken;
  };

  return {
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
      await output.start();
      return takeParts();
    },
    add: async base64 => {
      const { width, height, fps } = shape;
      const png = await (await fetch(`data:image/png;base64,${base64}`)).blob();
      const picture = await createImageBitmap(png);
      context.drawImage(picture, 0, 0);
      picture.close();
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
      return takeParts();
    },
    finish: async () => {
      await output.finalize();
      return takeParts();
    },
  };
}

(window as Window & { __eligianEncoder?: Encoder }).__eligianEncoder = createEncoder();

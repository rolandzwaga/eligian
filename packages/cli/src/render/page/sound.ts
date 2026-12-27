/** The sound track of `eligian render`: the clips of `media.ts` mixed, a stretch at a time. */
import { ALL_FORMATS, AudioBufferSink, Input, type InputAudioTrack, UrlSource } from 'mediabunny';
import type { SoundClip } from './media.js';

/** Of the sound track when no file says otherwise */
const DEFAULT_RATE = 48_000;
/** What AAC and players know best; a file with another rate is converted */
const RATES = [44_100, 48_000];

interface Sound {
  readonly track: InputAudioTrack;
  readonly sink: AudioBufferSink;
  readonly rate: number;
}

export interface SoundMixer {
  /** Undefined when none of the files has sound */
  readonly rate?: number;
  /** The sound from `from` up to `to`, in seconds */
  readonly mix: (from: number, to: number, clips: readonly SoundClip[]) => Promise<AudioBuffer>;
  /** For a video without a sound track: a clip with sound becomes a problem */
  readonly miss: (clips: readonly SoundClip[]) => Promise<void>;
  /** Files whose sound is not in the video, for the user */
  readonly takeProblems: () => string[];
}

/** `sources`: the files that may be heard; the first with sound gives the rate */
export async function createMixer(sources: readonly string[]): Promise<SoundMixer> {
  const sounds = new Map<string, Promise<Sound | undefined>>();
  let problems: string[] = [];

  const open = async (src: string): Promise<Sound | undefined> => {
    const track = await new Input({
      formats: ALL_FORMATS,
      source: new UrlSource(src),
    }).getPrimaryAudioTrack();
    // A video without sound
    if (!track) return undefined;
    return { track, sink: new AudioBufferSink(track), rate: await track.getSampleRate() };
  };
  const failed = (src: string, error: unknown) => {
    const name = src.startsWith('data:')
      ? 'a data: URL'
      : decodeURIComponent(src.split(/[?#]/)[0].split('/').pop()!);
    const reason = error instanceof Error ? error.message : String(error);
    problems.push(`the sound of ${name} is not in the video: ${reason}`);
    return undefined;
  };
  const soundOf = (src: string) => {
    const known = sounds.get(src) ?? open(src).catch(error => failed(src, error));
    sounds.set(src, known);
    return known;
  };

  let found: number | undefined;
  for (const src of sources) {
    // One that cannot be read is a problem only once it is heard
    const sound = await open(src).catch(() => undefined);
    if (!sound) continue;
    found = RATES.includes(sound.rate) ? sound.rate : DEFAULT_RATE;
    break;
  }
  const rate = found ?? DEFAULT_RATE;

  /** `length` samples of a file from sample `first` on, in one buffer; silent outside the file */
  const read = async ({ sink, rate, track }: Sound, first: number, length: number) => {
    const samples = new AudioBuffer({
      numberOfChannels: await track.getNumberOfChannels(),
      length,
      sampleRate: rate,
    });
    for await (const { buffer, timestamp } of sink.buffers(first / rate, (first + length) / rate)) {
      const at = Math.round(timestamp * rate) - first;
      const skipped = Math.max(0, -at);
      const count = Math.min(buffer.length - skipped, length - at - skipped);
      if (count <= 0) continue;
      for (let channel = 0; channel < samples.numberOfChannels; channel++) {
        const data = buffer.getChannelData(channel).subarray(skipped, skipped + count);
        samples.copyToChannel(data, channel, at + skipped);
      }
    }
    return samples;
  };

  return {
    rate: found,
    miss: async clips => {
      for (const { src } of clips) {
        if (await soundOf(src)) failed(src, 'the page did not have it at the start');
      }
    },
    takeProblems: () => {
      const taken = problems;
      problems = [];
      return taken;
    },
    mix: async (from, to, clips) => {
      const start = Math.round(from * rate);
      const context = new OfflineAudioContext(2, Math.round(to * rate) - start, rate);
      for (const clip of clips) {
        const sound = await soundOf(clip.src);
        if (!sound) continue;
        const begin = Math.max(from, clip.start);
        const end = Math.min(to, clip.end ?? to);
        const first = Math.round((clip.from + (begin - clip.start) * clip.rate) * sound.rate);
        const length = Math.ceil((end - begin) * clip.rate * sound.rate);
        if (length <= 0) continue;
        let buffer: AudioBuffer;
        try {
          buffer = await read(sound, first, length);
        } catch (error) {
          failed(clip.src, error);
          sounds.set(clip.src, Promise.resolve(undefined));
          continue;
        }
        const source = new AudioBufferSourceNode(context, { buffer, playbackRate: clip.rate });
        const volume = new GainNode(context, { gain: gainAt(clip, begin) });
        for (const [time, gain] of clip.gains) {
          if (time <= begin) volume.gain.setValueAtTime(gainAt(clip, begin), 0);
          else volume.gain.linearRampToValueAtTime(gain, time - from);
        }
        source.connect(volume).connect(context.destination);
        // On a whole sample: in between, the browser would blur the sound a little
        source.start(Math.round((begin - from) * rate) / rate);
      }
      return context.startRendering();
    },
  };
}

/** The loudness of a clip at a moment */
export function gainAt({ gains }: Pick<SoundClip, 'gains'>, time: number): number {
  const next = gains.findIndex(([at]) => at > time);
  if (next < 0) return gains[gains.length - 1][1];
  if (next === 0) return gains[0][1];
  const [[startedAt, before], [endsAt, after]] = [gains[next - 1], gains[next]];
  return before + ((after - before) * (time - startedAt)) / (endsAt - startedAt);
}

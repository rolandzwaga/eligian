/**
 * What the preview does with the references that `mapConfigFiles` finds: webview addresses, captions
 * as data URIs, and the list of files that do not exist.
 */

import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import type { IEngineConfiguration } from 'eligius';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import * as vscode from 'vscode';
import { MediaResolver } from '../MediaResolver.js';

const WEBVIEW_PREFIX = 'vscode-webview://test/';

const webview = {
  asWebviewUri: (uri: vscode.Uri) => ({
    toString: () => `${WEBVIEW_PREFIX}${uri.fsPath.replace(/\\/g, '/')}`,
  }),
} as unknown as vscode.Webview;

let tmp: string;
let documentDir: string;

function resolver(): MediaResolver {
  return new MediaResolver(webview, vscode.Uri.file(path.join(documentDir, 'story.eligian')));
}

function touch(relative: string): string {
  const file = path.join(documentDir, relative);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '');
  return file;
}

function webviewPathOf(value: unknown): string {
  expect(typeof value).toBe('string');
  expect(value as string).toMatch(new RegExp(`^${WEBVIEW_PREFIX}`));
  return path.resolve((value as string).slice(WEBVIEW_PREFIX.length));
}

const asConfig = (value: Record<string, unknown>) => value as unknown as IEngineConfiguration;

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-media-'));
  documentDir = path.join(tmp, 'project');
  fs.mkdirSync(documentDir);
});

afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
});

/** A config with a media timeline per source */
const videos = (...sources: string[]) =>
  asConfig({
    timelines: sources.map(src => ({ uri: src, positionSource: { sources: [{ src }] } })),
  });
const sourcesOf = (config: IEngineConfiguration): string[] =>
  (config as any).timelines.map((timeline: any) => timeline.positionSource.sources[0].src);

describe('MediaResolver.resolveMediaPaths', () => {
  test('resolves relative to the directory of the document, also outside it', () => {
    const files = [touch('media/clip.mp4'), touch('../shared/music.mp3')];
    const media = resolver();

    const sources = sourcesOf(
      media.resolveMediaPaths(videos('./media/clip.mp4', '../shared/music.mp3', 'media/clip.mp4'))
    );

    expect(sources.map(webviewPathOf)).toEqual([...files, files[0]]);
    expect(media.getMissingFiles()).toEqual([]);
  });

  test('takes an absolute path as a file', () => {
    const file = touch('abs.ogg');
    expect(webviewPathOf(sourcesOf(resolver().resolveMediaPaths(videos(file)))[0])).toBe(file);
  });

  test('a click that navigates to a video timeline still finds it (F163)', () => {
    touch('clip.mp4');
    const config = asConfig({
      ...videos('./clip.mp4'),
      routes: [{ name: 'clip', timelineUri: './clip.mp4', position: 2 }],
      actions: [
        {
          name: 'go',
          startOperations: [
            {
              systemName: 'broadcastEvent',
              operationData: { eventArgs: ['./clip.mp4', 0], eventName: 'request-timeline-uri' },
            },
          ],
        },
      ],
    });

    const result = resolver().resolveMediaPaths(config);

    expect(result.timelines[0].uri).toBe('./clip.mp4');
    expect(result.routes).toEqual(config.routes);
    expect(result.actions).toEqual(config.actions);
  });

  test('the pictures of the layout and of operations, and loadJson (F146)', () => {
    const [layout, shown, json] = ['a.svg', 'b.png', 'd.json'].map(touch);

    const result = resolver().resolveMediaPaths(
      asConfig({
        layoutTemplate: '<img src="./a.svg">',
        actions: [
          {
            startOperations: [
              { systemName: 'loadJson', operationData: { url: './d.json' } },
              { systemName: 'startAction', operationData: { image: './b.png' } },
            ],
          },
        ],
      })
    ) as any;

    expect(webviewPathOf(/src="([^"]*)"/.exec(result.layoutTemplate)?.[1])).toBe(layout);
    const [load, start] = result.actions[0].startOperations;
    expect(webviewPathOf(load.operationData.url)).toBe(json);
    expect(webviewPathOf(start.operationData.image)).toBe(shown);
  });

  test('puts captions in the configuration', () => {
    fs.writeFileSync(touch('en.vtt'), 'WEBVTT');
    const media = resolver();

    const result = media.resolveMediaPaths(
      asConfig({
        timelines: [{ positionSource: { tracks: [{ src: './en.vtt' }, { src: './nl.vtt' }] } }],
      })
    ) as any;

    expect(result.timelines[0].positionSource.tracks).toEqual([
      { src: `data:text/vtt;base64,${Buffer.from('WEBVTT').toString('base64')}` },
      { src: './nl.vtt' },
    ]);
    expect(media.getMissingFiles()).toEqual(['./nl.vtt']);
  });

  test('reports a file that does not exist once, and still gives it an address', () => {
    touch('present.mp4');
    const media = resolver();

    const sources = sourcesOf(
      media.resolveMediaPaths(videos('./present.mp4', './missing.mp4', './missing.mp4'))
    );

    expect(media.getMissingFiles()).toEqual(['./missing.mp4']);
    expect(webviewPathOf(sources[1])).toBe(path.join(documentDir, 'missing.mp4'));

    media.resolveMediaPaths(videos('./present.mp4'));
    expect(media.getMissingFiles()).toEqual([]);
  });

  test('reads an address with escapes and a fragment (F150)', () => {
    const file = touch('my clip.mp4');
    const media = resolver();

    const [plain, cut] = sourcesOf(
      media.resolveMediaPaths(videos('./my%20clip.mp4', './my%20clip.mp4#t=5'))
    );

    expect(webviewPathOf(plain)).toBe(file);
    expect(cut).toBe(`${plain}#t=5`);
    expect(media.getMissingFiles()).toEqual([]);
  });
});

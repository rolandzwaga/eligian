/** Which local files a compiled configuration refers to (`mapConfigFiles`). */
import type { IEngineConfiguration } from 'eligius';
import { describe, expect, test } from 'vitest';
import { configFiles, mapConfigFiles } from '../config-files.js';

type Data = Record<string, unknown>;

const withOperation = (systemName: string, operationData: Data, more: Data = {}) =>
  ({
    timelines: [],
    actions: [{ name: 'a', startOperations: [{ systemName, operationData }] }],
    ...more,
  }) as unknown as IEngineConfiguration;

const addressesOf = (config: IEngineConfiguration) =>
  configFiles(config).files.map(({ address }) => address);
const inOperation = (systemName: string, data: Data) =>
  addressesOf(withOperation(systemName, data));
const computedIn = (data: Data) =>
  configFiles(withOperation('setOperationData', { properties: data })).computed.map(
    ({ address }) => address
  );

describe('what operations put in the page', () => {
  test.each<[string, string, Data]>([
    ['an attribute', 'setElementAttributes', { attributes: { src: './a.png' } }],
    ['without a ./', 'createElement', { elementName: 'img', attributes: { src: 'a.png' } }],
    ['an argument', 'startAction', { actionOperationData: { image: './a.png' } }],
    ['the list of a loop', 'forEach', { collection: ['./a.png'], itemName: 'p' }],
    ['HTML', 'setElementContent', { template: '<p><img src="a.png"></p>' }],
    ['a style', 'setStyle', { properties: { 'background-image': "url('a.png')" } }],
    ['a texture', 'addControllerToElement', { rendererOptions: { map: './a.png' } }],
    [
      'before a part',
      'concatenateStrings',
      { strings: ["<img src='a.png' alt='", '$scope.x', "'>"] },
    ],
  ])('%s', (_name, systemName, data) => {
    const [address] = inOperation(systemName, data);
    expect(address).toMatch(/^(\.\/)?a\.png$/);
    const result = mapConfigFiles(withOperation(systemName, data), () => 'NEW');
    expect(JSON.stringify(result.actions)).toBe(
      JSON.stringify(withOperation(systemName, data).actions).replace(/(\.\/)?a\.png/, 'NEW')
    );
  });

  test.each<[string, string, Data]>([
    ['a sentence', 'setElementContent', { template: 'Save the image as photo.png' }],
    ['a text that is an address', 'setElementContent', { template: './photo.png' }],
    ['a selector', 'selectElement', { selector: '.photo.png' }],
    ['another host', 'setElementAttributes', { attributes: { src: 'https://x.y/a.png' } }],
    ['a value of the engine', 'setElementAttributes', { attributes: { src: '$scope.a.png' } }],
    ['an endpoint', 'httpPost', { url: './api.json' }],
    ['the name of a Lottie file', 'addControllerToElement', { url: './a[freeze=1].json' }],
    ['a word before the extension', 'setData', { resourcepath: 'img/a.png' }],
  ])('not %s', (_name, systemName, data) => expect(inOperation(systemName, data)).toEqual([]));

  test('the file of a media timeline is its name in a navigation, and a file in an attribute', () => {
    const timelines = [{ uri: './a.mp4', timelineActions: [] }];
    const data = { eventArgs: ['./a.mp4', 0], attributes: { src: './a.mp4' } };
    const result = mapConfigFiles(withOperation('any', data, { timelines }), () => 'NEW') as any;
    expect(result.actions[0].startOperations[0].operationData).toEqual({
      eventArgs: ['./a.mp4', 0],
      attributes: { src: 'NEW' },
    });
    expect(result.timelines[0].uri).toBe('./a.mp4');
  });

  test('an address that is put together while playing', () => {
    const part = '$scope.currentItem';
    expect(computedIn({ strings: ['./img/', part, '.png'] })).toEqual(['./img/….png']);
    expect(computedIn({ strings: ['img/', part, '.png'] })).toEqual(['img/….png']);
    expect(computedIn({ strings: ["<img src='./img/", part, ".png'>"] })).toEqual(['./img/….png']);
    // It cannot be told what these are
    expect(computedIn({ strings: [part, '.png'] })).toEqual([]);
    expect(computedIn({ strings: ['https://x.y/', part, '.png'] })).toEqual([]);
    expect(computedIn({ strings: ['./', part] })).toEqual([]);
    expect(computedIn({ strings: ['Saved as img/', part, '.png'] })).toEqual([]);
  });
});

test('the other places, with their origin and path', () => {
  const config = {
    ...withOperation('loadJson', { url: './d.json' }),
    layoutTemplate: '<img src="./l.png">',
    locales: { en: { hi: '<img src="./t.png">', name: './n.png' } },
    timelineProviderSettings: { lottie: { path: './p.json' } },
    timelines: [
      {
        uri: './v.mp4',
        positionSource: { sources: [{ src: './v.mp4' }], tracks: [{ src: './c.vtt' }] },
      },
    ],
  } as unknown as IEngineConfiguration;
  expect(configFiles(config).files).toEqual([
    { address: './p.json', origin: 'settings', path: 'timelineProviderSettings.lottie' },
    { address: './l.png', origin: 'layout', path: 'layoutTemplate', at: 5 },
    { address: './t.png', origin: 'content', path: 'locales' },
    { address: './d.json', origin: 'data', path: 'actions[0].startOperations[0]' },
    { address: './v.mp4', origin: 'settings', path: 'timelines[0]' },
    { address: './c.vtt', origin: 'settings', path: 'timelines[0]' },
  ]);
  const before = JSON.stringify(config);
  mapConfigFiles(config, () => 'NEW');
  expect(JSON.stringify(config)).toBe(before);
});

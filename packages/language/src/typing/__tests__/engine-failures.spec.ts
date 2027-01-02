/** Runs the operations of the installed Eligius with wrong values, against the table of them. */
import { JSDOM } from 'jsdom';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { THROWS, type WrongValue } from '../engine-failures.js';

const VALUES: Readonly<Record<WrongValue, unknown>> = {
  string: 'zzz',
  number: 5,
  boolean: true,
  object: { k: 1 },
  array: ['q'],
  unknown: 'zzz',
};

type Data = Record<string, unknown>;
type $ = (selector: string) => unknown;
/** Per operation: data with which it works, and what an earlier operation left */
const VALID: Readonly<Record<string, readonly [Data, (($: $) => Data)?]>> = {
  addGlobalsToOperation: [{ globalProperties: ['g'] }],
  announceToScreenReader: [{ message: 'm', priority: 'polite' }],
  broadcastEvent: [{ eventArgs: [1], eventName: 'x' }],
  calc: [{ left: 1, right: 2, operator: '+' }],
  clearOperationData: [{ properties: ['a'] }, () => ({ a: 1 })],
  clearStorage: [{ storageType: 'local', key: 'k' }],
  compareDate: [{ date1: '2020-01-01', date2: '2021-01-01' }],
  concatenateStrings: [{ strings: ['a'] }],
  createElement: [{ elementName: 'p' }],
  formatDate: [{ format: 'YYYY' }, () => ({ date: new Date(0) })],
  formatText: [{ transformation: 'uppercase' }, () => ({ textContent: 'a' })],
  getAttributesFromElement: [{ attributeNames: ['id'] }, $ => ({ selectedElement: $('#box') })],
  getElementDimensions: [{ modifier: '+10' }, $ => ({ selectedElement: $('#box') })],
  httpDelete: [{ url: '/x' }],
  httpPost: [{ url: '/x', body: { a: 1 }, headers: { a: 'b' } }],
  httpPut: [{ url: '/x', body: { a: 1 }, headers: { a: 'b' } }],
  invokeObjectMethod: [
    { methodName: 'f', methodArguments: [1] },
    () => ({ instance: { f: (x: unknown) => x } }),
  ],
  loadFromStorage: [{ key: 'k', storageType: 'local' }],
  loadJson: [{ url: '/x.json' }],
  math: [{ args: [1, 2], functionName: 'max' }],
  removePropertiesFromOperationData: [{ propertyNames: ['a'] }, () => ({ a: 1 })],
  reparentElement: [{ newParentSelector: '#other' }, $ => ({ selectedElement: $('#box') })],
  saveToStorage: [{ key: 'k', value: 1, storageType: 'local' }],
  scrollToPosition: [{ x: 1, y: 2 }],
  setData: [{ properties: { '$operationdata.n': 1 } }],
  setElementAttributes: [{ attributes: { title: 'q' } }, $ => ({ selectedElement: $('#box') })],
  setElementContent: [
    { template: '<b></b>', insertionType: 'append' },
    $ => ({ selectedElement: $('#box') }),
  ],
  setGlobalData: [{ propertyNames: ['a'] }, () => ({ a: 1 })],
  setStyle: [{ properties: { width: '3px' } }, $ => ({ selectedElement: $('#box') })],
  substringText: [{ start: 1 }, () => ({ textContent: 'hello' })],
};

const GLOBALS = [
  'window',
  'document',
  'HTMLElement',
  'Element',
  'Node',
  'localStorage',
  'sessionStorage',
  'requestAnimationFrame',
] as const;

let $: $;
let eligius: Record<string, (data: Data) => unknown>;

beforeAll(async () => {
  const { window } = new JSDOM('', { url: 'http://localhost/', pretendToBeVisual: true });
  window.scrollTo = () => {};
  for (const name of GLOBALS) {
    vi.stubGlobal(name, name === 'window' ? window : (window as unknown as Data)[name]);
  }
  // Both need the window when they load
  $ = (await import('jquery')).default as unknown as $;
  vi.stubGlobal('$', $);
  vi.stubGlobal('jQuery', $);
  eligius = (await import('eligius')) as unknown as typeof eligius;
  const response = {
    ok: true,
    status: 200,
    headers: { get: () => 'application/json' },
    json: async () => ({}),
    text: async () => '{}',
  };
  // The engine checks the headers by what the browser does with them
  vi.stubGlobal('fetch', async (_url: string, { headers }: { headers?: HeadersInit } = {}) => {
    new Headers(headers);
    return response;
  });
});
afterAll(() => vi.unstubAllGlobals());

/** What the operation throws, if it does */
async function run(name: string, data: Data): Promise<string | undefined> {
  document.body.innerHTML = '<div id="app"><p id="box">x</p><p id="other"></p></div>';
  const scope = {
    automatic: false,
    operations: [],
    currentIndex: -1,
    variables: {},
    eventbus: { broadcast: () => {}, broadcastForTopic: () => {} },
    services: { getEngineRoot: () => $('#app'), prefersReducedMotion: () => false },
  };
  try {
    await eligius[name].call(scope, data);
    return undefined;
  } catch (error) {
    return String(error);
  }
}

// `animateParameter` needs a running timeline: its source says "when easing is unknown"
const ENTRIES = Object.entries(THROWS).filter(([id]) => id !== 'animateParameter.easing');

describe('what Eligius does with a wrong value', () => {
  test.each(Object.keys(VALID))('%s works with a right one', async name => {
    const [data, before] = VALID[name];
    expect(await run(name, { ...before?.($), ...data })).toBeUndefined();
  });

  test.each(ENTRIES)('%s throws', async (id, wrong) => {
    const [name, input] = id.split('.');
    const [data, before] = VALID[name];
    // Of the right type it can still be a wrong value, as a selector that finds nothing
    const right = Array.isArray(data[input]) ? 'array' : typeof data[input];
    const other = wrong.includes('unknown') ? 'string' : 'unknown';
    const kinds = (Object.keys(VALUES) as WrongValue[]).filter(k => k !== right && k !== other);
    const failing: WrongValue[] = [];
    for (const kind of kinds) {
      if (await run(name, { ...before?.($), ...data, [input]: VALUES[kind] })) failing.push(kind);
    }
    expect([...failing].sort()).toEqual([...wrong].sort());
  });

  test.each(['saveToStorage.value', 'httpPost.body', 'httpPut.body'])(
    '%s takes any value, though the metadata says object',
    async id => {
      const [name, input] = id.split('.');
      for (const value of Object.values(VALUES)) {
        expect(await run(name, { ...VALID[name][0], [input]: value })).toBeUndefined();
      }
    }
  );
});

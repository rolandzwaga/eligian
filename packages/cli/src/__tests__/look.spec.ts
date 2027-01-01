/** `eligian look` and the MCP tool `eligian_look`. The pictures themselves need a Chrome or Edge. */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { MAX_POSITIONS } from '../mcp/tools/look.js';
import { defaultPositions, lookAt, MAX_PICTURES, startsGreen } from '../render/look.js';
import { runLook } from '../render/look-command.js';
import { cliBin, type InMemoryServer, startInMemoryServer } from './mcp-test-client.js';
import { canRender, RENDER_LIMIT_MS } from './render-helpers.js';

const DOCS = path.join(import.meta.dirname, '__fixtures__', 'mcp', 'docs-mini');

let directory: string;
beforeAll(() => {
  directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-look-spec-')));
  const write = (name: string, text: string) => fs.writeFileSync(path.join(directory, name), text);
  write(
    'page.html',
    `<div id="page">
  <div id="box"></div>
  <p id="far">Nobody sees this</p>
  <div id="aria-live-region">An announcement for a screen reader is there on purpose</div>
  <p id="hidden-far">Nor this, but it is not visible</p>
  <p id="narrow">A long text in a small box</p>
  <img id="picture" src="data:image/png;base64,AAAA" alt="">
</div>`
  );
  write(
    'page.css',
    `body { margin: 0; overflow: hidden; background: #000; }
#page { position: relative; height: 180px; overflow: hidden; }
#box { width: 100px; height: 100px; background: #f00; transition: width 1s; }
#box.wide { width: 200px; }
#far, #hidden-far, #aria-live-region { position: absolute; left: 900px; top: 0; }
#hidden-far { opacity: 0; }
#narrow { width: 40px; height: 12px; margin: 0; overflow: hidden; }`
  );
  write(
    'main.eligian',
    `layout "./page.html"
styles "./page.css"

timeline "main" in "#page" using raf duration 4s {
  at 2s.. target "#box" [ addClass("wide") ] [ removeClass("wide") ]
}
`
  );
});
afterAll(() => fs.rmSync(directory, { recursive: true, force: true }));

const timeline = (...starts: number[]) =>
  ({
    timelineActions: starts.map(start => ({ duration: { start } })),
  }) as unknown as Parameters<typeof defaultPositions>[0];

describe('where eligian look looks', () => {
  it('is where the events start, each once and in order, and always at 0', () => {
    expect(defaultPositions(timeline(4, 1, 1))).toEqual([0, 1, 4]);
    expect(defaultPositions(timeline())).toEqual([0]);
  });

  it('is at most six of them, with the first and the last', () => {
    const positions = defaultPositions(timeline(...Array.from({ length: 21 }, (_, i) => i)));
    expect(positions).toEqual([0, 4, 8, 12, 16, 20]);
    expect(positions).toHaveLength(MAX_PICTURES);
    // The tool states the limit itself: it does not load the bundler
    expect(MAX_POSITIONS).toBe(MAX_PICTURES);
  });
});

/** The first row of a PNG with these bytes; `startsGreen` reads nothing else */
const png = (...pixels: number[]): Buffer => {
  const data = deflateSync(Buffer.from([0, ...pixels]));
  const chunk = (name: string, body: Buffer) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length);
    head.write(name, 4, 'latin1');
    return Buffer.concat([head, body, Buffer.alloc(4)]);
  };
  // The data can be in more than one chunk
  return Buffer.concat([
    Buffer.alloc(8),
    chunk('IHDR', Buffer.alloc(13)),
    chunk('IDAT', data.subarray(0, 3)),
    chunk('IDAT', data.subarray(3)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
};

describe('startsGreen', () => {
  it('reads the first pixel', () => {
    expect(startsGreen(png(0, 255, 0))).toBe(true);
    expect(startsGreen(png(255, 255, 255))).toBe(false);
  });
});

describe('the options of eligian look', () => {
  afterEach(() => vi.restoreAllMocks());
  const DEFAULTS = { size: '320x180', type: 'png', format: 'pretty', output: '.' };

  it.each([
    [{ size: '3x3' }, '--size must be'],
    [{ type: 'gif' }, '--type must be png or jpeg'],
    [{ format: 'xml' }, '--format must be pretty or json'],
    [{ at: '1,x' }, '--at must be positions'],
    [{ at: '1,2,3,4,5,6,7' }, '--at takes at most 6'],
    [{ route: 'one', at: '1' }, 'does not go with --at'],
    [{ route: 'one', timeline: 'main' }, 'does not go with --timeline'],
  ])('%j is refused with exit code 2', async (options, message) => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await runLook('main.eligian', { ...DEFAULTS, ...options })).toBe(2);
    expect(error.mock.calls.join()).toContain(message);
  });
});

describe.skipIf(!canRender)('pictures', () => {
  const smallProgram = (name: string, css: string, host = '') => {
    const at = (file: string) => path.join(directory, name, file);
    fs.mkdirSync(at('.'), { recursive: true });
    fs.writeFileSync(
      at('page.html'),
      '<div id="page"><div id="pane"><p id="end">end</p></div><p id="above">a</p><p id="below">b</p></div>'
    );
    fs.writeFileSync(at('page.css'), css);
    fs.writeFileSync(at('host.ts'), `${host}\nexport const operations = { hello: d => d };`);
    fs.writeFileSync(
      at('main.eligian'),
      `layout "./page.html"
styles "./page.css"
extensions "./host.ts" { operation hello() }

timeline "main" in "#page" using raf duration 4s {
  at 0s.. [ hello() ]
  at 2s.. target "#end" [ scrollToElement("smooth", "start") ]
}
`
    );
    return at('main.eligian');
  };
  const PANE =
    '#pane { height: 50px; overflow: auto; } #end { margin-top: 5000px; height: 90px; background: #f00; }';
  const picture = { width: 320, height: 180, type: 'png' } as const;

  it(
    'show a smooth scroll where it ends, and all that the console says from the start',
    async () => {
      const warnings: string[] = [];
      const entry = smallProgram('scroll', PANE, "console.error('top of the module');");
      const { pictures } = await lookAt(entry, {
        ...picture,
        at: [2, 2, 2],
        onWarning: text => warnings.push(text),
      });
      expect(pictures[1]!.image.equals(pictures[0]!.image)).toBe(true);
      expect(pictures[2]!.image.equals(pictures[0]!.image)).toBe(true);
      expect(warnings).toEqual([expect.stringContaining('top of the module')]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'say what the page cannot scroll to',
    async () => {
      const outside =
        '#above { position: absolute; top: -300px; } #below { position: absolute; top: 150vh; }';
      const problems = async (name: string, css: string) => {
        const entry = smallProgram(name, `${PANE} ${outside} ${css}`);
        const { pictures } = await lookAt(entry, { ...picture, at: [0] });
        return pictures[0]!.findings.map(({ selector }) => selector);
      };
      expect(await problems('scrolls', '')).toEqual(['#above']);
      expect(await problems('fixed', 'body { overflow: hidden; }')).toEqual(['#above', '#below']);
    },
    RENDER_LIMIT_MS
  );

  let server: InMemoryServer | undefined;
  afterEach(async () => {
    await server?.close();
    server = undefined;
  });
  const call = async (args: object) => {
    server ??= await startInMemoryServer({
      cwd: directory,
      docsRoot: DOCS,
      smoke: { cliPath: cliBin() },
    });
    return server.callTool('eligian_look', { path: 'main.eligian', ...args });
  };

  it(
    'are of the asked positions, after the transitions, with what is wrong in the layout',
    async () => {
      const warnings: string[] = [];
      const { timeline: name, pictures } = await lookAt(path.join(directory, 'main.eligian'), {
        at: [0, 3, 1, 9],
        width: 320,
        height: 180,
        type: 'png',
        onWarning: text => warnings.push(text),
      });
      expect(name).toBe('main');
      // Past the end the engine stays where it is, and that is said
      expect(pictures.map(({ position }) => position)).toEqual([0, 3, 1, 1]);
      expect(warnings).toEqual([
        'the timeline "main" does not go to 9 s (it lasts 4 s): the picture shows 1 s',
      ]);
      // The box is wide at 3 s, and only there
      expect(pictures[0]!.image.equals(pictures[2]!.image)).toBe(true);
      expect(pictures[0]!.image.equals(pictures[1]!.image)).toBe(false);
      expect(pictures[0]!.findings.map(({ selector, problem }) => [selector, problem])).toEqual([
        ['#far', 'outside-the-page'],
        ['#narrow', 'text-cut-off'],
        ['#picture', 'image-not-loaded'],
      ]);
    },
    RENDER_LIMIT_MS
  );

  it(
    'come from the tool as image blocks after the text, and nothing stays behind',
    async () => {
      const temp = () =>
        fs.readdirSync(os.tmpdir()).filter(name => name.startsWith('eligian-look-mcp-'));
      const before = temp();
      const { raw, isError } = await call({ at: [0, 3], width: 320, height: 180 });
      expect(isError, JSON.stringify(raw).slice(0, 500)).toBe(false);
      const { content } = raw as {
        content: { type: string; text?: string; data?: string; mimeType?: string }[];
      };
      expect(content.map(({ type }) => type)).toEqual(['text', 'image', 'image']);
      const text = JSON.parse(content[0]!.text!);
      expect(text).toMatchObject({ timeline: 'main', warnings: [] });
      expect(text.header).toContain('eligian_look');
      expect(text.pictures.map(({ position }: { position: number }) => position)).toEqual([0, 3]);
      expect(content[0]!.text).not.toContain('"image"');
      for (const { data, mimeType } of content.slice(1)) {
        expect(mimeType).toBe('image/jpeg');
        // A JPEG starts with FF D8 FF
        expect(Buffer.from(data!, 'base64').subarray(0, 3).toString('hex')).toBe('ffd8ff');
      }
      expect(raw).not.toHaveProperty('structuredContent');
      expect(temp()).toEqual(before);
    },
    RENDER_LIMIT_MS
  );

  it(
    'are refused with the reason of the command, or when it takes too long',
    async () => {
      const wrong = await call({ timeline: 'nope' });
      expect(wrong.isError).toBe(true);
      expect(wrong.payload.error.message).toContain('there is no timeline "nope"');

      const both = await call({ route: 'one', at: [1] });
      expect(both.payload.error.message).toContain('does not go with timeline or at');

      const late = await call({ timeoutMs: 1000 });
      expect(late.isError).toBe(true);
      expect(late.payload.error.message).toContain('stopped after 1000 ms');
    },
    RENDER_LIMIT_MS
  );
});

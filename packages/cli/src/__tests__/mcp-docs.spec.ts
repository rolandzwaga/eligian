/**
 * Spec 058 Phase 1 (FR-019, SC-011; plan C9 "docs"): the `eligian_docs` tool, through
 * `handle` over freshly generated docs (the generator's real output as `docsRoot`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getCompilerVersion } from '@eligian/language';
import { Effect } from 'effect';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { generateKnowledge } from '../../scripts/generate-knowledge.js';
import { loadKnowledge } from '../mcp/knowledge/load.js';
import { searchIndex } from '../mcp/knowledge/search.js';
import { withoutCompiled } from '../mcp/knowledge/select.js';
import type { IndexEntry, Knowledge } from '../mcp/knowledge/types.js';
import type { EffectAi } from '../mcp/paths.js';
import { handle, NAME, type Parameters, type ToolContext } from '../mcp/tools/docs.js';
import {
  type InMemoryServer,
  startInMemoryServer,
  type ToolCallResult,
} from './mcp-test-client.js';

const BODY_WORD_CAP = 6000;
const BODY_CHAR_CAP = 40_000;

/** A declared failure on the wire (FR-005, FR-006): its `error`, after the shape checks. */
const expectFailure = (result: ToolCallResult, kind: string) => {
  const raw = result.raw as { content: { type: string; text: string }[] };
  const text = raw.content[0].text;
  expect(result.isError).toBe(true);
  expect(text.startsWith('{"header":')).toBe(true);
  expect(JSON.parse(text).error.kind).toBe(kind);
  expect(raw).not.toHaveProperty('structuredContent');
  return result.payload.error as { kind: string; message: string; path?: string };
};

describe('eligian_docs', () => {
  let docsRoot: string;
  let ai: EffectAi;
  let knowledge: Knowledge;
  let index: readonly IndexEntry[];
  const versions = getCompilerVersion();

  const context = (): ToolContext => ({
    ai,
    cwd: process.cwd(),
    docsRoot,
    versions,
    requestId: '1',
  });
  const call = (params: typeof Parameters.Type) => Effect.runPromise(handle(params, context()));
  const entry = (id: string): IndexEntry => {
    const found = index.find(e => e.id === id);
    if (found === undefined) throw new Error(`no index entry '${id}'`);
    return found;
  };

  beforeAll(async () => {
    ai = await import('effect/ai');
    docsRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-mcp-docs-'));
    await generateKnowledge({ outDir: docsRoot });
    index = JSON.parse(fs.readFileSync(path.join(docsRoot, 'index.json'), 'utf8')) as IndexEntry[];
    knowledge = await Effect.runPromise(loadKnowledge(docsRoot));
  }, 300_000);

  afterAll(() => {
    fs.rmSync(docsRoot, { recursive: true, force: true });
  });

  it('no arguments: the index', async () => {
    const payload = await call({});

    // FR-077 ruling 2026-11-05: operations are not listed, they have their own tool
    const listed = index.filter(e => e.kind !== 'operation');
    expect(payload.index?.map(e => e.id)).toEqual(listed.map(e => e.id));
    expect(payload.operations?.count).toBe(index.length - listed.length);
    expect(payload.operations?.see).toContain('eligian_operations');
    for (const [i, item] of (payload.index ?? []).entries()) {
      const source = listed[i];
      if (source.kind === 'example') {
        expect(item).toEqual({ id: source.id, title: source.title });
      } else {
        // FR-077 ruling 2026-11-05: use_cases, words and see are detail data
        expect(item).toEqual({
          id: source.id,
          title: source.title,
          kind: source.kind,
          card: source.card,
        });
      }
    }
    expect(index.some(e => e.kind === 'operation')).toBe(true);
    expect(index.some(e => e.kind !== 'operation')).toBe(true);
    expect(payload.cards).toBeUndefined();
    expect(payload.bodies).toBeUndefined();
    expect(payload.hits).toBeUndefined();
    expect(JSON.stringify(payload).length).toBeLessThanOrEqual(12000);
  });

  it('example entries are listed with id and title only', async () => {
    // FR-075 / FR-077: a synthetic docs root, so the rule holds before the generator emits examples
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-mcp-docs-examples-'));
    try {
      const entries: IndexEntry[] = [
        {
          id: 'example/title-card',
          title: 'A title card',
          kind: 'example',
          use_cases: ['title card'],
          words: 40,
          see: [],
          card: 'A title card that fades in.',
        },
        {
          id: 'operation/addClass',
          title: 'addClass',
          kind: 'operation',
          use_cases: [],
          words: 9,
          see: [],
          card: 'NEEDS: selectedElement',
        },
        {
          id: 'map-dataflow',
          title: 'Map: dataflow',
          kind: 'mapping',
          use_cases: ['operation data'],
          words: 31,
          see: ['example/title-card'],
          card: 'How operation data flows.',
        },
      ];
      fs.writeFileSync(path.join(root, 'index.json'), JSON.stringify(entries));
      fs.writeFileSync(path.join(root, 'overlays.json'), '{"byCode":{},"bySource":{}}');

      const payload = await Effect.runPromise(handle({}, { ...context(), docsRoot: root }));

      expect(payload.operations).toEqual({
        count: 1,
        see: expect.stringContaining('eligian_operations'),
      });
      expect(payload.index).toEqual([
        { id: 'example/title-card', title: 'A title card' },
        {
          id: 'map-dataflow',
          title: 'Map: dataflow',
          kind: 'mapping',
          card: 'How operation data flows.',
        },
      ]);
      // `ids` still returns the example's card
      const cards = await Effect.runPromise(
        handle({ ids: ['example/title-card'] }, { ...context(), docsRoot: root })
      );
      expect(cards.cards).toEqual([
        { id: 'example/title-card', title: 'A title card', card: 'A title card that fades in.' },
      ]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('ids: cards', async () => {
    const payload = await call({ ids: ['operation/addClass'] });
    const addClass = entry('operation/addClass');

    expect(payload.cards).toEqual([
      { id: addClass.id, title: addClass.title, card: addClass.card },
    ]);
    expect(payload.cards?.[0].card.startsWith('NEEDS: ')).toBe(true);
    expect(payload.bodies).toBeUndefined();
    expect(payload.index).toBeUndefined();
    expect(payload.unknown).toBeUndefined();
  });

  it('detail: bodies, overflow in notReturned', async () => {
    const largest = index
      .filter(e => e.kind !== 'operation' && e.words <= BODY_WORD_CAP)
      .sort((a, b) => b.words - a.words)
      .slice(0, 6);
    const ids = largest.map(e => e.id);
    expect(largest.reduce((sum, e) => sum + e.words, 0)).toBeGreaterThan(BODY_WORD_CAP);

    const payload = await call({ ids, detail: true, compiled: true });
    const bodies = payload.bodies ?? [];
    const notReturned = payload.notReturned ?? [];

    expect(bodies.length).toBeGreaterThan(0);
    expect(notReturned.length).toBeGreaterThan(0);
    expect(bodies.reduce((sum, b) => sum + entry(b.id).words, 0)).toBeLessThanOrEqual(
      BODY_WORD_CAP
    );
    expect([...bodies.map(b => b.id), ...notReturned].sort()).toEqual([...ids].sort());
    for (const body of bodies) {
      expect(body.title).toBe(entry(body.id).title);
      expect(body.body).toBe(knowledge.body(body.id));
    }
    expect(payload.cards).toBeUndefined();
  });

  // The call Claude Code refused in the deep-links eval: 68,203 characters, under 6,000 words
  it('detail: at most 40,000 characters of bodies, the rest in notReturned', async () => {
    const ids = ['storyboard', 'map-routes', 'presentation-patterns'];
    expect(ids.reduce((sum, id) => sum + entry(id).words, 0)).toBeLessThanOrEqual(BODY_WORD_CAP);

    const payload = await call({ ids, detail: true, compiled: true });

    expect(payload.bodies?.map(b => b.id)).toEqual(['storyboard', 'map-routes']);
    expect(payload.notReturned).toEqual(['presentation-patterns']);
    expect(JSON.stringify(payload.bodies?.map(b => b.body)).length).toBeLessThanOrEqual(
      BODY_CHAR_CAP
    );
  });

  it('detail: without the compiled JSON the three fit, and every example is still there', async () => {
    const ids = ['storyboard', 'map-routes', 'presentation-patterns'];
    const payload = await call({ ids, detail: true });

    expect(payload.bodies?.map(b => b.id)).toEqual(ids);
    expect(payload.notReturned).toBeUndefined();
    const examples = (text = '') => text.split('\n').filter(line => /^`{3,}eligian/.test(line));
    for (const { id, body } of payload.bodies ?? []) {
      expect(body, id).not.toMatch(/^`{3,}json compiled$/m);
      expect(examples(body), id).toEqual(examples(knowledge.body(id)));
    }
    const patterns = knowledge.body('presentation-patterns') ?? '';
    expect(patterns).toMatch(/^`{3,}json compiled$/m);
    expect(withoutCompiled(patterns).length).toBeLessThan(patterns.length / 3);
  });

  it('the bare name of an operation, example or controller is its id', async () => {
    const payload = await call({ ids: ['addClass', 'operation/addClass', 'stagger-inline'] });
    expect(payload.cards?.map(c => c.id)).toEqual(['operation/addClass', 'example/stagger-inline']);
    expect(payload.unknown).toBeUndefined();

    const controller = await call({ ids: ['LottieController'], detail: true });
    expect(controller.bodies).toEqual([
      expect.objectContaining({ id: 'controllers#LottieController', title: 'LottieController' }),
    ]);
    expect(controller.bodies?.[0].body.startsWith('## LottieController\n')).toBe(true);
    // The headings of its overlay are inside its section, the next controller is not
    expect(controller.bodies?.[0].body).toContain('### Pitfalls');
    expect(controller.bodies?.[0].body).not.toMatch(/^## Mutation/m);
  });

  it('<id>#<heading> is one section; a wrong heading is an unknown id', async () => {
    const payload = await call({
      ids: ['decisions#state-lives-in-a-range', 'decisions#no such heading'],
      detail: true,
    });
    expect(payload.bodies?.map(b => b.id)).toEqual(['decisions#State lives in a range']);
    expect(payload.bodies?.[0].body.match(/^## /gm)).toHaveLength(1);
    expect(payload.unknown?.map(u => u.id)).toEqual(['decisions#no such heading']);
  });

  it('detail: a chunk over the character cap comes back when it is asked for first', async () => {
    expect(JSON.stringify(knowledge.body('controllers')).length).toBeGreaterThan(BODY_CHAR_CAP);

    const first = await call({ ids: ['controllers', 'storyboard'], detail: true, compiled: true });
    expect(first.bodies?.map(b => b.id)).toEqual(['controllers']);
    expect(first.notReturned).toEqual(['storyboard']);

    const second = await call({
      ids: ['storyboard', 'controllers'],
      detail: true,
      compiled: true,
    });
    expect(second.bodies?.map(b => b.id)).toEqual(['storyboard']);
    expect(second.notReturned).toEqual(['controllers']);
  });

  it('diagnostics returned whole with detail', async () => {
    const payload = await call({ ids: ['diagnostics'], detail: true });

    expect(payload.bodies).toEqual([
      { id: 'diagnostics', title: entry('diagnostics').title, body: knowledge.body('diagnostics') },
    ]);
    expect(payload.notReturned ?? []).toEqual([]);
  });

  // Spec 060 FR-023 / FR-028 (SC-020, SC-026): the whole chunk comes back, not an omission
  it('controllers body has STATUS: constrained for both', async () => {
    const payload = await call({ ids: ['controllers'], detail: true });

    expect(payload.notReturned ?? []).toEqual([]);
    expect(payload.bodies?.map(b => b.id)).toEqual(['controllers']);
    const lines = (payload.bodies?.[0].body ?? '').split('\n');
    const headings = lines.map((line, i) => (line.startsWith('## ') ? i : -1)).filter(i => i > -1);
    for (const name of ['CanvasController', 'PinnedLabelController']) {
      const start = lines.indexOf(`## ${name}`);
      expect(start, name).toBeGreaterThan(-1);
      const end = Math.min(...headings.filter(heading => heading > start), lines.length);
      expect(lines.slice(start, end), name).toContain('STATUS: constrained');
    }
  });

  it('query: at most 8 hits, operations-index among them', async () => {
    const payload = await call({ query: 'selectElement' });
    const hits = payload.hits ?? [];

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(8);
    expect(hits.map(h => h.id)).toContain('operations-index');
    expect(hits.map(h => h.id)).toContain('operation/selectElement');
    for (const hit of hits) {
      expect(hit.card).toBe(entry(hit.id).card);
      expect(hit.title).toBe(entry(hit.id).title);
      expect(Object.keys(hit)).not.toContain('body');
    }
    expect(payload.bodies).toBeUndefined();
  });

  describe('canvas chunks by query (spec 060 phase 5 SC-008)', () => {
    it.each([
      ['canvas renderer', 'map-canvas-rendering'],
      ['pinned label anchor', 'map-pinned-labels'],
      ['animateParameter easing', 'map-frame-parameters'],
      ['shader frag template', 'map-shaders'],
      ['WebGL', 'map-canvas-rendering'],
      ['three.js scene', 'map-canvas-rendering'],
      ['GSAP animation', 'map-gsap-animations'],
    ])('%s → %s in the first 3', (query, id) => {
      expect(
        searchIndex(knowledge, query, 8)
          .slice(0, 3)
          .map(hit => hit.id)
      ).toContain(id);
    });
  });

  describe('route chunk by query (spec 061 phase 4)', () => {
    it.each(['deep link', 'navigate to route', 'browser back button'])(
      '%s → map-routes in the first 3',
      query => {
        expect(
          searchIndex(knowledge, query, 8)
            .slice(0, 3)
            .map(hit => hit.id)
        ).toContain('map-routes');
      }
    );
  });

  describe('marks by query', () => {
    it.each(['mark a named moment on a timeline', 'seek to a named position'])(
      '%s → map-timeline-and-providers first',
      query => {
        expect(searchIndex(knowledge, query, 8)[0]?.id).toBe('map-timeline-and-providers');
      }
    );
  });

  it('ids map-canvas-rendering, detail: true returns the body', async () => {
    const payload = await call({ ids: ['map-canvas-rendering'], detail: true });
    const text = JSON.stringify(payload);

    expect(text).toContain('CanvasController');
    expect(text).toContain('renderer Globe');
  });

  it('unknown ids get the 3 closest', async () => {
    const payload = await call({ ids: ['operation/addClas', 'diagnostic', 'diagnostics'] });

    expect(payload.cards?.map(c => c.id)).toEqual(['diagnostics']);
    expect(payload.unknown?.map(u => u.id)).toEqual(['operation/addClas', 'diagnostic']);
    for (const unknown of payload.unknown ?? []) {
      expect(unknown.closest).toHaveLength(3);
      for (const id of unknown.closest) expect(index.some(e => e.id === id)).toBe(true);
    }
    expect(payload.unknown?.[0].closest[0]).toBe('operation/addClass');
    expect(payload.unknown?.[1].closest[0]).toBe('diagnostics');
  });

  it('header first', async () => {
    for (const params of [{}, { ids: ['diagnostics'] }, { query: 'timeline' }]) {
      const payload = await call(params);
      expect(Object.keys(payload)[0]).toBe('header');
      expect(payload.header).toBe(
        `eligian ${versions.compiler} · eligius ${versions.eligius} · ${NAME} · -`
      );
      expect(payload.header.endsWith(' · eligian_docs · -')).toBe(true);
    }
  });

  describe('eligian_docs on the wire', () => {
    const servers: InMemoryServer[] = [];
    const emptyDirs: string[] = [];

    const start = async (root: string): Promise<InMemoryServer> => {
      const server = await startInMemoryServer({ cwd: process.cwd(), docsRoot: root });
      servers.push(server);
      return server;
    };

    afterEach(async () => {
      for (const server of servers.splice(0)) await server.close();
      for (const dir of emptyDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
    });

    it('7 ids are refused by the schema (2025-06-18)', async () => {
      const server = await start(docsRoot);
      const initialized = await server.request('initialize', {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'mcp-docs.spec', version: '0' },
      });
      expect(initialized.error).toBeUndefined();
      expect((initialized.result as { protocolVersion: string }).protocolVersion).toBe(
        '2025-06-18'
      );
      await server.notify('notifications/initialized');
      const ids = index.slice(0, 7).map(e => e.id);
      expect(ids).toHaveLength(7);

      const response = await server.request('tools/call', { name: NAME, arguments: { ids } });

      expect(response.error?.code).toBe(-32602);
      expect(response).not.toHaveProperty('result');
    });

    it('7 ids are refused by the schema (2025-11-25)', async () => {
      const server = await start(docsRoot);
      const initialized = await server.request('initialize', {
        protocolVersion: '2025-11-25',
        capabilities: {},
        clientInfo: { name: 'mcp-docs.spec', version: '0' },
      });
      expect(initialized.error).toBeUndefined();
      await server.notify('notifications/initialized');
      const ids = index.slice(0, 7).map(e => e.id);
      expect(ids).toHaveLength(7);

      const response = await server.request('tools/call', { name: NAME, arguments: { ids } });

      expect(response).not.toHaveProperty('error');
      const result = response.result as {
        content: { type: string; text: string }[];
        isError?: boolean;
      };
      expect(result.isError).toBe(true);
      expect(result.content[0].text.startsWith(`Invalid parameters for tool '${NAME}'`)).toBe(true);
      expect(result).not.toHaveProperty('structuredContent');
      expect(result.content[0].text).not.toContain('"cards"');
      expect(result.content[0].text).not.toContain('"bodies"');
    });

    it('a missing docsRoot is kind internal naming it', async () => {
      const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-mcp-docs-empty-'));
      emptyDirs.push(empty);
      const server = await start(empty);

      const error = expectFailure(await server.callTool(NAME, {}), 'internal');

      expect(error.message).toContain(path.resolve(empty));
      expect(error.path).toBe(path.resolve(empty));
    });
  });
});

/**
 * The `versions` part of `eligian_project` (`mcp/versions.ts`): the lookup on npm (a fake `fetch`;
 * the vitest config turns the real one off) and the report about a project on disk. Also the
 * release data that the published package.json carries (`scripts/release-notes.cjs`).
 */
import * as fs from 'node:fs';
import { createRequire } from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  compareVersions,
  type Latest,
  makeLatestLookup,
  makeUpdateNotice,
  readLatest,
  versionsReport,
} from '../mcp/versions.js';
import { startInMemoryServer } from './mcp-test-client.js';

const { releasesOf } = createRequire(import.meta.url)('../../../../scripts/release-notes.cjs') as {
  releasesOf: (changelog: string) => { version: string; date: string; changes: string[] }[];
};

const HOUR = 3_600_000;
const release = (version: string) => ({
  version,
  date: '2026-12-26',
  changes: [`Added: new in ${version}`],
});
const LATEST: Latest = { version: '1.6.0', releases: ['1.6.0', '1.5.0', '1.4.0'].map(release) };

let root: string;
beforeEach(() => {
  root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-versions-')));
});
afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true });
});

const write = (file: string, content: unknown): void => {
  const target = path.join(root, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof content === 'string' ? content : JSON.stringify(content));
};

/** A project with `eligian` in its package.json and, unless null, installed. */
const project = (installed: string | null, declared = '^1.0.0'): void => {
  write('package.json', { devDependencies: { eligian: declared } });
  if (installed !== null) write('node_modules/eligian/package.json', { version: installed });
};

describe('makeLatestLookup', () => {
  const answering = (body: unknown, init?: ResponseInit) =>
    vi.fn(async (_url: unknown, _init?: RequestInit) => new Response(JSON.stringify(body), init));

  const lookup = (fetch: ReturnType<typeof answering>, clock = { now: 1_000_000 }) => ({
    clock,
    ask: makeLatestLookup({
      stateDir: path.join(root, 'state'),
      env: {},
      fetch: fetch as unknown as typeof globalThis.fetch,
      now: () => clock.now,
    }),
  });

  it('asks npm once a day, also in a new server', async () => {
    const fetch = answering({ name: 'eligian', ...LATEST });
    const { clock, ask } = lookup(fetch);
    expect(await Promise.all([ask(), ask()])).toEqual([LATEST, LATEST]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0]![0]).toBe('https://registry.npmjs.org/eligian/latest');
    expect(Object.keys(fetch.mock.calls[0]![1] ?? {})).toEqual(['signal']);

    clock.now += 23 * HOUR;
    expect(await lookup(fetch, clock).ask()).toEqual(LATEST);
    expect(fetch).toHaveBeenCalledTimes(1);

    clock.now += 2 * HOUR;
    await ask();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('without an answer: unknown, and asked again after an hour', async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError('fetch failed');
    });
    const { clock, ask } = lookup(fetch as never);
    expect(await ask()).toBeUndefined();
    expect(await ask()).toBeUndefined();
    expect(fetch).toHaveBeenCalledTimes(1);
    clock.now += HOUR;
    await ask();
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('an error status, a broken cache and a clock that went back', async () => {
    expect(await lookup(answering({ version: '9.9.9' }, { status: 503 })).ask()).toBeUndefined();
    write('state/update-check.json', '{ not json');
    expect(await lookup(answering(LATEST)).ask()).toEqual(LATEST);
    const later = answering(LATEST);
    await lookup(later, { now: 1000 }).ask();
    expect(later).toHaveBeenCalledTimes(1);
  });

  it('ELIGIAN_NO_UPDATE_CHECK: no request and no file', async () => {
    const fetch = answering(LATEST);
    const ask = makeLatestLookup({
      stateDir: path.join(root, 'state'),
      env: { ELIGIAN_NO_UPDATE_CHECK: '1' },
      fetch: fetch as unknown as typeof globalThis.fetch,
    });
    expect(await ask()).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
    expect(fs.existsSync(path.join(root, 'state'))).toBe(false);
  });

  it('reads the answer defensively', () => {
    expect(readLatest({ version: '2.0.0-beta.1' })).toBeUndefined();
    expect(readLatest('<html>')).toBeUndefined();
    expect(readLatest({ version: '1.7.0' })).toEqual({ version: '1.7.0', releases: [] });
    const { releases } = readLatest({
      version: '1.7.0',
      releases: [
        { version: 'x' },
        { version: '1.7.0', changes: ['a\n\nb', 7, 'c'.repeat(300)] },
        null,
      ],
    })!;
    expect(releases).toEqual([{ version: '1.7.0', date: '', changes: ['a b', 'c'.repeat(200)] }]);
  });
});

describe('versionsReport', () => {
  const report = (server: string, latest: Latest | null = LATEST, serverDir?: string) =>
    versionsReport({
      dir: root,
      root,
      server,
      latest: latest ?? undefined,
      ...(serverDir ? { serverDir } : {}),
    });

  it('compares by number, not by letter', () => {
    expect(compareVersions('1.10.0', '1.9.3')).toBeGreaterThan(0);
    expect(compareVersions('1.6.1', '1.6.1')).toBe(0);
  });

  it('current: no releases, no advice', async () => {
    project('1.6.0');
    expect(await report('1.6.0')).toEqual({
      server: '1.6.0',
      installed: '1.6.0',
      declared: '^1.0.0',
      latest: '1.6.0',
      status: 'current',
    });
  });

  it('an old project: what changed since, and the command to ask about', async () => {
    project('1.4.0');
    const { status, releases, advice } = await report('1.6.0');
    expect(status).toBe('update-available');
    expect(releases?.map(({ version }) => version)).toEqual(['1.6.0', '1.5.0']);
    expect(advice?.[0]).toContain('ask before updating');
    expect(advice?.[0]).toContain(`\`npm install --save-dev eligian@^1.6.0\` in ${root}`);
    expect(advice?.some(line => line.includes('differ'))).toBe(true);
    expect(advice?.some(line => line.startsWith('This MCP server is'))).toBe(false);
  });

  it('the package manager and the kind of dependency decide the command', async () => {
    write('package.json', { dependencies: { eligian: '^1.0.0' } });
    write('node_modules/eligian/package.json', { version: '1.4.0' });
    write('pnpm-lock.yaml', '');
    expect((await report('1.6.0')).advice?.[0]).toContain('`pnpm add eligian@^1.6.0`');
  });

  it('an old server outside the project: restart it', async () => {
    const { installed, status, advice } = await report('1.5.0');
    expect([installed, status]).toEqual([null, 'update-available']);
    expect(advice?.[0]).toMatch(/^This MCP server is eligian 1\.5\.0; 1\.6\.0 is available/);
  });

  it('a server that runs from the project: one update, then a restart', async () => {
    project('1.4.0');
    const { advice } = await report('1.4.0', LATEST, path.join(root, 'node_modules', 'eligian'));
    expect(advice?.[0]).toContain('Restart this MCP server after it');
    expect(advice).toHaveLength(2);
  });

  it('npm unknown: unknown, but a project older than the server is still seen', async () => {
    project('1.6.0');
    expect(await report('1.6.0', null)).toMatchObject({ latest: null, status: 'unknown' });
    project('1.4.0');
    const old = await report('1.6.0', null);
    expect(old).toMatchObject({ latest: null, status: 'update-available' });
    expect(old).not.toHaveProperty('releases');
  });

  it('newer than npm is current; a package.json above the root is not read', async () => {
    project(null);
    expect(await report('1.7.0')).toMatchObject({ status: 'current', installed: null });
    const dir = path.join(root, 'talk');
    fs.mkdirSync(dir);
    const inner = await versionsReport({ dir, root: dir, server: '1.6.0', latest: LATEST });
    expect(inner.declared).toBeNull();
    const nested = await versionsReport({ dir, root, server: '1.6.0', latest: LATEST });
    expect(nested.declared).toBe('^1.0.0');
  });
});

it('makeUpdateNotice: each text once, nothing while current', async () => {
  project('1.6.0');
  const notice = makeUpdateNotice({ server: '1.6.0' });
  const ask = () => notice({ dir: root, root, latest: LATEST });
  expect(await ask()).toBeUndefined();
  project('1.4.0');
  const text = await ask();
  expect(text).toContain('ask before updating');
  expect(text).toContain('eligian_project lists what changed');
  expect(text).not.toContain('All changes');
  expect(await ask()).toBeUndefined();
  project('1.5.0');
  expect(await ask()).toContain('The project uses eligian 1.5.0');
});

it('eligian_project and eligian_check carry the report', { timeout: 60_000 }, async () => {
  project('0.0.1');
  write('main.eligian', 'timeline "main" in "#stage" using raf {\n  at 0s..1s [ log("hi") ]\n}\n');
  const latest = { version: '999.0.0', releases: [release('999.0.0')] };
  const server = await startInMemoryServer({
    cwd: root,
    docsRoot: path.join(__dirname, '__fixtures__', 'mcp', 'docs-mini'),
    brief: { stateDir: path.join(root, 'state') },
    latest: async () => latest,
  });
  try {
    const { payload } = await server.callTool('eligian_project', { path: 'main.eligian' });
    expect(payload.programs).toHaveLength(1);
    expect(payload.versions).toMatchObject({
      installed: '0.0.1',
      latest: '999.0.0',
      status: 'update-available',
      releases: latest.releases,
    });
    // The check an agent runs after every edit says it too, once
    const check = async () =>
      (await server.callTool('eligian_check', { paths: ['main.eligian'] })).payload;
    const first = await check();
    expect(first.files, JSON.stringify(first)).toHaveLength(1);
    expect(first.update).toContain('The project uses eligian 0.0.1; 999.0.0 is available');
    expect(await check()).not.toHaveProperty('update');
  } finally {
    await server.close();
  }
});

describe('the advice', () => {
  it('names the package manager of package.json', async () => {
    project('1.4.0');
    write('pnpm-lock.yaml', '');
    write('inner/package.json', {
      packageManager: 'yarn@4.5.0',
      devDependencies: { eligian: '^1.4.0' },
    });
    const { advice } = await versionsReport({
      dir: path.join(root, 'inner'),
      root,
      server: '1.4.0',
      latest: LATEST,
    });
    expect(advice?.join('\n')).toContain('yarn add --dev eligian@^1.6.0');
  });
});

describe('the releases of the changelog', () => {
  it('CLI sections only, with the title of every entry', () => {
    const changelog = [
      '# Changelog',
      '## Unreleased',
      '- **Not yet.** Text.',
      '## CLI 1.6.0 and extension 1.5.0 (2026-12-24)',
      '### Added',
      '- **Marks: names for moments.** More text.',
      '  - a detail',
      '- **Routes (spec 061 phase 1).** Text.',
      '### Fixed',
      '- Plain first sentence. Second sentence.',
      '## Extension 1.4.1 (2026-12-23)',
      '- **Only the extension.** Text.',
    ].join('\r\n');
    expect(releasesOf(changelog)).toEqual([
      {
        version: '1.6.0',
        date: '2026-12-24',
        changes: [
          'Added: Marks: names for moments',
          'Added: Routes',
          'Fixed: Plain first sentence',
        ],
      },
    ]);
  });

  it('the real changelog has the version of the package on top', () => {
    const repo = path.resolve(__dirname, '../../../..');
    const [newest] = releasesOf(fs.readFileSync(path.join(repo, 'CHANGELOG.md'), 'utf8'));
    const manifest = JSON.parse(
      fs.readFileSync(path.join(repo, 'packages/cli/package.json'), 'utf8')
    );
    expect(newest?.version).toBe(manifest.version);
    expect(newest?.changes.length).toBeGreaterThan(0);
  });
});

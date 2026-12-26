/**
 * The `versions` part of `eligian_project` and the `update` notice of `eligian_check`: the version of `eligian` that answers (the server), the
 * one installed in the project and the newest on npm, with what changed in between.
 *
 * `makeLatestLookup` is the only code of the MCP server that uses the internet: one GET of the npm
 * registry's `eligian/latest`, at most once a day (the answer is kept in the state directory), at
 * most 2 seconds, and never when `ELIGIAN_NO_UPDATE_CHECK` is set. It sends nothing about the user
 * or the project. Every failure is an unknown newest version, never an error of the tool.
 *
 * The releases are the `releases` field of the published package.json (`scripts/pack-hooks.cjs`).
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { writeFileAtomic } from '../atomic-write.js';

export interface Release {
  readonly version: string;
  readonly date: string;
  readonly changes: readonly string[];
}

/** The newest version on npm. */
export interface Latest {
  readonly version: string;
  readonly releases: readonly Release[];
}

export type LatestLookup = () => Promise<Latest | undefined>;

export interface VersionsReport {
  readonly server: string;
  /** The `eligian` in the project's node_modules; null when there is none */
  readonly installed: string | null;
  /** The range in the project's package.json; null when it does not name `eligian` */
  readonly declared: string | null;
  /** The newest on npm; null when it is not known (offline, or the check is off) */
  readonly latest: string | null;
  readonly status: 'current' | 'update-available' | 'unknown';
  /** The releases after the oldest version in use, newest first */
  readonly releases?: readonly Release[];
  readonly advice?: readonly string[];
}

const REGISTRY_URL = 'https://registry.npmjs.org/eligian/latest';
const CACHE_FILE = 'update-check.json';
const HOUR = 3_600_000;
const CHANGELOG_URL = 'https://github.com/rolandzwaga/eligian/blob/main/CHANGELOG.md';

const ALL_CHANGES = 'All changes: ';

/** A release version; a pre-release is not one, and is never advised. */
const VERSION = /^(\d+)\.(\d+)\.(\d+)$/;

/** Negative when `a` is older than `b`. Both are `VERSION`s. */
export function compareVersions(a: string, b: string): number {
  const [left, right] = [a, b].map(version => version.split('.').map(Number));
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

/** One line of at most 200 characters: the text goes to an agent. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim().slice(0, 200);

/** The registry's (or the cache's) answer, read defensively; undefined without a release version. */
export function readLatest(answer: unknown): Latest | undefined {
  if (!isRecord(answer) || typeof answer.version !== 'string' || !VERSION.test(answer.version)) {
    return undefined;
  }
  const releases: Release[] = [];
  for (const entry of Array.isArray(answer.releases) ? answer.releases.slice(0, 20) : []) {
    if (!isRecord(entry) || typeof entry.version !== 'string' || !VERSION.test(entry.version)) {
      continue;
    }
    const changes = Array.isArray(entry.changes) ? entry.changes.slice(0, 60) : [];
    releases.push({
      version: entry.version,
      date: typeof entry.date === 'string' ? oneLine(entry.date) : '',
      changes: changes.filter(change => typeof change === 'string').map(oneLine),
    });
  }
  return { version: answer.version, releases };
}

export interface LatestLookupOptions {
  readonly stateDir: string;
  readonly env?: NodeJS.ProcessEnv;
  readonly fetch?: typeof globalThis.fetch;
  readonly now?: () => number;
}

/** The newest version, from the cache or from npm (see the top of the file). */
export function makeLatestLookup(options: LatestLookupOptions): LatestLookup {
  const { stateDir, env = process.env, now = Date.now } = options;
  const file = path.join(stateDir, CACHE_FILE);

  /** The kept answer while it is fresh: a day, or an hour when npm did not answer. */
  const kept = async (): Promise<{ latest: Latest | undefined } | undefined> => {
    try {
      const cache: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
      if (!isRecord(cache) || typeof cache.checkedAt !== 'number') return undefined;
      const latest = readLatest(cache.latest);
      const age = now() - cache.checkedAt;
      return age >= 0 && age < (latest ? 24 * HOUR : HOUR) ? { latest } : undefined;
    } catch {
      return undefined;
    }
  };

  const ask = async (): Promise<Latest | undefined> => {
    let latest: Latest | undefined;
    try {
      const response = await (options.fetch ?? globalThis.fetch)(REGISTRY_URL, {
        signal: AbortSignal.timeout(2000),
      });
      if (response.ok) latest = readLatest(await response.json());
    } catch {
      // Offline, too slow, or not JSON
    }
    try {
      await fs.mkdir(stateDir, { recursive: true, mode: 0o700 });
      await writeFileAtomic(file, JSON.stringify({ checkedAt: now(), latest: latest ?? null }));
    } catch {
      // A state directory that cannot be written: the next call asks again
    }
    return latest;
  };

  let running: Promise<Latest | undefined> | undefined;
  return () => {
    if (env.ELIGIAN_NO_UPDATE_CHECK) return Promise.resolve(undefined);
    running ??= kept()
      .then(cache => (cache ? cache.latest : ask()))
      .finally(() => {
        running = undefined;
      });
    return running;
  };
}

async function readJson(file: string): Promise<Record<string, unknown> | undefined> {
  try {
    const value: unknown = JSON.parse(await fs.readFile(file, 'utf8'));
    return isRecord(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

const exists = (file: string): Promise<boolean> =>
  fs.access(file).then(
    () => true,
    () => false
  );

/** `dir` and the directories above it, up to and including `last` (default: the top). */
function* upwards(dir: string, last?: string): Generator<string> {
  for (let current = dir; ; current = path.dirname(current)) {
    yield current;
    if (current === last || path.dirname(current) === current) return;
  }
}

const INSTALL_COMMANDS: readonly (readonly [lockfile: string, add: string, dev: string])[] = [
  ['pnpm-lock.yaml', 'pnpm add', '--save-dev'],
  ['yarn.lock', 'yarn add', '--dev'],
  ['bun.lock', 'bun add', '--dev'],
  ['bun.lockb', 'bun add', '--dev'],
];

interface ProjectVersion {
  readonly installed: string | null;
  readonly installedIn?: string;
  readonly declared: string | null;
  /** The directory of the package.json that names `eligian` */
  readonly declaredIn?: string;
  readonly dev: boolean;
}

/** The project's `eligian`: its package.json up to `root`, its install as Node finds it. */
async function projectVersion(dir: string, root: string): Promise<ProjectVersion> {
  let declared: string | null = null;
  let declaredIn: string | undefined;
  let dev = true;
  for (const current of upwards(dir, root)) {
    const manifest = await readJson(path.join(current, 'package.json'));
    for (const field of ['devDependencies', 'dependencies']) {
      const dependencies = manifest?.[field];
      if (declared !== null || !isRecord(dependencies)) continue;
      if (typeof dependencies.eligian !== 'string') continue;
      declared = dependencies.eligian;
      declaredIn = current;
      dev = field === 'devDependencies';
    }
    if (declared !== null) break;
  }
  for (const current of upwards(dir)) {
    const installedIn = path.join(current, 'node_modules', 'eligian');
    const version = (await readJson(path.join(installedIn, 'package.json')))?.version;
    if (typeof version === 'string') {
      return { installed: version, installedIn, declared, declaredIn, dev };
    }
  }
  return { installed: null, declared, declaredIn, dev };
}

/** The command that updates `eligian` in `dir`, for the package manager whose lockfile is there. */
async function installCommand(dir: string, version: string, dev: boolean): Promise<string> {
  for (const current of upwards(dir)) {
    for (const [lockfile, add, devFlag] of INSTALL_COMMANDS) {
      if (await exists(path.join(current, lockfile))) {
        return `${add} ${dev ? `${devFlag} ` : ''}eligian@^${version}`;
      }
    }
    if (await exists(path.join(current, 'package-lock.json'))) break;
  }
  return `npm install ${dev ? '--save-dev ' : ''}eligian@^${version}`;
}

/** Whether two paths are one directory, links followed (pnpm links packages). */
async function isSameDirectory(a: string, b: string): Promise<boolean> {
  try {
    const [left, right] = await Promise.all([fs.realpath(a), fs.realpath(b)]);
    return left === right;
  } catch {
    return false;
  }
}

export interface VersionsInput {
  /** The directory of the program(s) */
  readonly dir: string;
  readonly root: string;
  readonly server: string;
  /** The package directory of the running server */
  readonly serverDir?: string;
  readonly latest: Latest | undefined;
}

export async function versionsReport(input: VersionsInput): Promise<VersionsReport> {
  const { dir, root, server, latest } = input;
  const project = await projectVersion(dir, root);
  const { installed, declared } = project;
  const facts = { server, installed, declared, latest: latest?.version ?? null };

  const inUse = [server, installed].filter(
    (version): version is string => version !== null && VERSION.test(version)
  );
  const byAge = [...inUse, ...(latest ? [latest.version] : [])].sort(compareVersions);
  const newest = byAge[byAge.length - 1];
  const isOld = (version: string | null): version is string =>
    version !== null && VERSION.test(version) && compareVersions(version, newest) < 0;
  if (!isOld(server) && !isOld(installed)) {
    return { ...facts, status: latest ? 'current' : 'unknown' };
  }

  const oldest = byAge[0];
  const releases = (latest?.releases ?? []).filter(
    release => compareVersions(release.version, oldest) > 0
  );
  const serverIsInstalled =
    project.installedIn !== undefined &&
    input.serverDir !== undefined &&
    (await isSameDirectory(project.installedIn, input.serverDir));
  const advice: string[] = [];
  if (isOld(installed)) {
    const where = project.declaredIn ?? dir;
    const command = await installCommand(where, newest, project.dev);
    advice.push(
      `The project uses eligian ${installed}; ${newest} is available. Tell the user what is new and ask before updating. ` +
        `The update: \`${command}\` in ${where}, then eligian_check and eligian_smoke on every program.` +
        (serverIsInstalled ? ' Restart this MCP server after it: it runs from that install.' : '')
    );
  }
  if (isOld(server) && !serverIsInstalled) {
    advice.push(
      `This MCP server is eligian ${server}; ${newest} is available. Ask the user to restart it: one that ` +
        'starts with `npx` then takes the newest version its range allows; otherwise update that install first.'
    );
  }
  if (installed !== null && installed !== server) {
    advice.push(
      `The project's eligian (${installed}) and this server (${server}) differ, so the project's own ` +
        '`eligian check` can judge a program differently.'
    );
  }
  advice.push(`${ALL_CHANGES}${CHANGELOG_URL}`);
  return {
    ...facts,
    status: 'update-available',
    ...(releases.length > 0 ? { releases } : {}),
    advice,
  };
}

export type UpdateNotice = (
  input: Pick<VersionsInput, 'dir' | 'root' | 'latest'>
) => Promise<string | undefined>;

/**
 * The `update` of `eligian_check`, which an agent also runs for a small edit of an existing
 * presentation, where it may never call `eligian_project`: the advice in one text, and each text
 * once per server, so that it does not come back after every edit.
 */
export function makeUpdateNotice(
  server: Pick<VersionsInput, 'server' | 'serverDir'>
): UpdateNotice {
  const told = new Set<string>();
  return async input => {
    const { advice } = await versionsReport({ ...server, ...input });
    if (advice === undefined) return undefined;
    const notice = [
      ...advice.filter(line => !line.startsWith(ALL_CHANGES)),
      'eligian_project lists what changed (`versions`).',
    ].join(' ');
    if (told.has(notice)) return undefined;
    told.add(notice);
    return notice;
  };
}

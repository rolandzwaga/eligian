/**
 * `eligian init [dir] [--template <name>] [--title <title>] [--force]`
 * (audit feature idea #12).
 *
 * Writes a starter project (see `starterFiles` in @eligian/language): a
 * presentation that checks without errors, its layout, styles, locales, a
 * package.json with check / build / fmt scripts and a README. Existing files
 * are never overwritten without `--force`.
 *
 * Spec 058 Phase 2 (FR-064, Q7; plan E2): after the starter, the agent files of
 * each client are merged in through `setupAgents`, always in the `node` form
 * (`<dir>/node_modules/eligian/bin/cli.js`: the starter depends on `eligian`).
 *
 * Spec 059 Phase 2 (FR-060, P9): with `firstRecord` (the CLI action only, never `eligian_init`),
 * the project's first record of known programs, minus the `main.eligian` it wrote.
 */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { findStarter, STARTER_ENTRY, STARTERS, starterFiles } from '@eligian/language';
import { type AgentClient, type AgentFileResult, setupAgents } from './agents.js';
import { writeFirstRecord } from './mcp/brief/known-programs.js';

export interface InitOptions {
  readonly template: string;
  /** The presentation title (default: from the directory name) */
  readonly title?: string;
  readonly force: boolean;
  readonly cwd: string;
  /** The clients whose agent files are written (default `['claude']`; `[]` is `--no-agents`) */
  readonly agents?: readonly AgentClient[];
  /** The generated docs (`agents-block.md`); default: `docs/` next to the bundle */
  readonly docsRoot?: URL | string;
  /** FR-060: write `<dir>/.eligian/programs.json` minus the starter's entry; the CLI only (P9) */
  readonly firstRecord?: boolean;
  /** Spec 061 phase 4: the `chapters` starter with routes; `eligian init` never sets it */
  readonly routes?: boolean;
}

export interface InitOutcome {
  readonly output: string;
  readonly exitCode: number;
  /** Every agent file with its status, when the starter was written */
  readonly agentFiles?: readonly AgentFileResult[];
}

/** "my-talk" → "My Talk" */
export function titleFromDirectory(directory: string): string {
  const words = path
    .basename(path.resolve(directory))
    .split(/[-_\s]+/)
    .filter(Boolean);
  return (
    words.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ') || 'My Presentation'
  );
}

export async function runInit(directory: string, options: InitOptions): Promise<InitOutcome> {
  const starter = findStarter(options.template);
  if (!starter) {
    const names = STARTERS.map(s => s.name).join(', ');
    return {
      output: `Unknown template '${options.template}'. Use one of: ${names}`,
      exitCode: 2,
    };
  }
  const target = path.resolve(options.cwd, directory);
  const title = options.title?.trim() || titleFromDirectory(target);
  const files = starterFiles(starter.name, { title, routes: options.routes });

  if (!options.force) {
    const existing: string[] = [];
    for (const file of Object.keys(files)) {
      if (await exists(path.join(target, file))) existing.push(file);
    }
    if (existing.length > 0) {
      return {
        output: `Not overwriting existing files in ${displayDir(directory)}: ${existing.join(', ')}\nUse --force to overwrite them.`,
        exitCode: 1,
      };
    }
  }

  for (const [file, content] of Object.entries(files)) {
    const full = path.join(target, file);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content, 'utf-8');
  }

  const agentFiles = await setupAgents(target, options.agents ?? ['claude'], {
    command: {
      form: 'node',
      cliPath: path.join(target, 'node_modules', 'eligian', 'bin', 'cli.js'),
    },
    docsRoot: options.docsRoot ?? new URL('./docs/', import.meta.url),
  });
  if (options.firstRecord) await writeFirstRecord(target, [path.join(target, STARTER_ENTRY)]);

  const inPlace = path.resolve(options.cwd) === target;
  const lines = [
    `Created ${displayDir(directory)} (${starter.label} starter): ${Object.keys(files).join(', ')}`,
    ...agentFiles.map(
      ({ file, status, message }) =>
        `Agent file ${file}: ${status}${message === undefined ? '' : ` (${message})`}`
    ),
    ...starter.notes.map(note => `Note: ${note}`),
    '',
    'Next:',
    ...(inPlace ? [] : [`  cd ${directory}`]),
    `  eligian check ${STARTER_ENTRY}`,
    '  open the folder in VS Code and run "Eligian: Preview Timeline" (Ctrl+K V)',
  ];
  return { output: lines.join('\n'), exitCode: 0, agentFiles };
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

function displayDir(directory: string): string {
  return directory === '.' || directory === '' ? 'the current directory' : `${directory}/`;
}

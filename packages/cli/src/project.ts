/**
 * `eligian project [folder]`: how the files of a project hang together (spec 069 phase 3), and with
 * `--touches` which programs, timelines and events a change of an action or a file reaches.
 *
 * Exit codes: 0, or 2 when there is nothing to show (no files, an unknown name).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  type ProjectGraph,
  projectGraph,
  type TouchedPlace,
  type Touches,
  touchesOf,
  withLoadedDocuments,
} from '@eligian/language';
import chalk from 'chalk';
import { expandPatterns } from './check/files.js';
import { displayPath } from './check/reporters.js';

export const PROJECT_FORMATS = ['pretty', 'json'] as const;

export interface ProjectOptions {
  readonly format: (typeof PROJECT_FORMATS)[number];
  readonly cwd: string;
  /** The name of an action, or a file */
  readonly touches?: string;
}

/** Of the actions and of the timelines; `--format json` has all */
const MOST_SHOWN = 10;

interface ProjectOutcome {
  readonly output: string;
  readonly error?: string;
  readonly exitCode: 0 | 2;
}

/** What `--touches` names: a file when there is one, from the folder or the current directory */
export function askedFor(
  name: string,
  folders: readonly string[]
):
  | { readonly file: string; readonly name?: undefined }
  | { readonly name: string; readonly file?: undefined } {
  const file = folders
    .map(folder => path.resolve(folder, name))
    .find(each => fs.statSync(each, { throwIfNoEntry: false })?.isFile());
  return file ? { file } : { name };
}

/** With every path as it is shown, and without what is empty */
const relativePaths = <T>(value: T, show: (file: string) => string): unknown =>
  JSON.parse(
    JSON.stringify(value, (_, item) =>
      typeof item === 'string' && path.isAbsolute(item) ? show(item) : item
    )
  );

export async function runProject(
  folder: string,
  { format, cwd, touches }: ProjectOptions
): Promise<ProjectOutcome> {
  const files = await expandPatterns([folder], cwd);
  if (files.length === 0) {
    return { output: '', error: `No .eligian files in ${folder}`, exitCode: 2 };
  }
  const show = (file: string) => displayPath(file, cwd);
  const print = (value: unknown, text: () => string): ProjectOutcome => ({
    output: format === 'json' ? JSON.stringify(relativePaths(value, show), null, 2) : text(),
    exitCode: 0,
  });
  return withLoadedDocuments(files, ({ documents }) => {
    if (touches === undefined) {
      const graph = projectGraph(documents.values());
      return print(graph, () => graphText(graph, show));
    }
    const asked = askedFor(touches, [cwd, path.resolve(cwd, folder)]);
    const touched = touchesOf(documents.values(), asked);
    if (touched.found.length === 0) {
      const error = asked.file
        ? `No program in ${folder} uses ${touches}`
        : `No action or file in ${folder} has the name '${touches}'`;
      return { output: '', error, exitCode: 2 as const };
    }
    return print(touched, () => touchesText(touched, show));
  });
}

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;

function graphText(
  { programs, libraries, actions, timelines }: ProjectGraph,
  show: (file: string) => string
): string {
  const list = (title: string, items: readonly string[]) =>
    items.length === 0 ? [] : [`  ${title}`, ...items.map(item => `    ${item}`)];
  const usedBy = (users: readonly string[]) =>
    users.length === 0 ? chalk.gray('nobody') : users.map(show).join(', ');
  const number = (n: number) => String(n).padStart(3);
  const biggest = <
    T extends { readonly name: string; readonly file: string; readonly line: number },
  >(
    title: string,
    all: readonly T[],
    size: (each: T) => string
  ) =>
    all.length === 0
      ? []
      : [
          [
            title,
            ...all
              .slice(0, MOST_SHOWN)
              .map(each => `  ${size(each)}  ${each.name}  ${show(each.file)}:${each.line}`),
          ],
        ];
  const blocks = [
    ...programs.map(program => [
      chalk.underline(show(program.file)),
      ...list('libraries', program.libraries.map(show)),
      ...list('files', program.files.map(show)),
    ]),
    ...libraries.map(({ file, programs: users, actions }) => [
      `${chalk.underline(show(file))}  library, used by ${count(users.length, 'program')}`,
      ...actions.map(({ name, programs: own }) => `  ${name}  ${usedBy(own)}`),
    ]),
    ...biggest(
      'biggest actions (operations, nesting, parameters)',
      actions,
      ({ operations, nesting, parameters }) =>
        [operations, nesting, parameters].map(number).join(' ')
    ),
    ...biggest('biggest timelines (events)', timelines, ({ events }) => number(events)),
  ];
  const total = `${count(programs.length, 'program')}, ${count(libraries.length, 'library', 'libraries')}`;
  return [...blocks.map(lines => lines.join('\n')), total].join('\n\n');
}

const placeText = ({ line, text }: TouchedPlace) => `    ${String(line).padStart(4)}  ${text}`;

function touchesText(
  { found, actions, programs }: Touches,
  show: (file: string) => string
): string {
  const at = ({ file, line }: { readonly file: string; readonly line?: number }) =>
    line === undefined ? show(file) : `${show(file)}:${line}`;
  const title = found.map(each =>
    each.kind === 'action' ? `action ${each.name}  ${at(each)}` : `${each.kind} ${at(each)}`
  );
  const through =
    actions.length === 0
      ? []
      : [['through the actions', ...actions.map(each => `  ${each.name}  ${at(each)}`)].join('\n')];
  const blocks = programs.map(({ file, places, through: files }) => {
    const timelines = [...new Set(places.map(({ timeline }) => timeline))];
    return [
      chalk.underline(show(file)),
      ...files.map(each => `  through ${show(each)}`),
      ...timelines.flatMap(timeline => [
        timeline === undefined ? '  outside the timelines' : `  timeline "${timeline}"`,
        ...places.filter(place => place.timeline === timeline).map(placeText),
      ]),
    ].join('\n');
  });
  const places = programs.reduce((sum, program) => sum + program.places.length, 0);
  return [
    title.join('\n'),
    ...through,
    ...blocks,
    `${count(programs.length, 'program')}, ${count(places, 'place')}`,
  ].join('\n\n');
}

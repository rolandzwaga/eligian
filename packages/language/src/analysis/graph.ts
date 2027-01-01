/**
 * How the files of a project hang together (spec 069 phase 3): which program uses which library,
 * action and file, and what a change of one of them touches. `eligian project` and
 * `eligian_project` show it. Paths are absolute.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { type AstNode, AstUtils, type LangiumDocument } from 'langium';
import { cssStringsOf } from '../css/css-strings.js';
import {
  type ActionDefinition,
  isActionDefinition,
  isInteractionStatement,
  isLibrary,
  isOperationCall,
  isProgram,
  isSequenceBlock,
  isStringLiteral,
  isTimeline,
} from '../generated/ast.js';
import { programFiles, type ReadText } from '../utils/program-files.js';
import { listedActionName } from '../utils/started-actions.js';
import { type ActionSize, isAnyAction, sizeOf } from './complexity.js';
import { openProject, type Project, type ProjectFile } from './project.js';

export interface GraphProgram {
  readonly file: string;
  readonly libraries: readonly string[];
  /** Its other files that are there: layout, stylesheets, media, host code, and what those name */
  readonly files: readonly string[];
}

export interface GraphLibrary {
  readonly file: string;
  /** The programs that reach it */
  readonly programs: readonly string[];
  readonly actions: readonly {
    readonly name: string;
    readonly line: number;
    /** The programs that use it, also through another action */
    readonly programs: readonly string[];
  }[];
}

/** What the sizes of an action or a timeline are for: the biggest ones first */
export interface ActionInGraph extends ActionSize {
  readonly name: string;
  readonly file: string;
  readonly line: number;
}

export interface TimelineInGraph {
  readonly name: string;
  readonly file: string;
  readonly line: number;
  /** An item of a `sequence` counts as one, and so does a `stagger` */
  readonly events: number;
}

export interface ProjectGraph {
  readonly programs: readonly GraphProgram[];
  readonly libraries: readonly GraphLibrary[];
  /** Every action, also the private ones and those of events; the one with the most operations first */
  readonly actions: readonly ActionInGraph[];
  /** The one with the most events first */
  readonly timelines: readonly TimelineInGraph[];
}

/** A place in a program or library */
export interface TouchedPlace {
  readonly file: string;
  readonly line: number;
  /** The start of the event, block or statement */
  readonly text: string;
  readonly timeline?: string;
}

export interface Touches {
  /** What the name stands for: more than one action can have it */
  readonly found: readonly {
    readonly kind: 'action' | 'library' | 'program' | 'file';
    readonly name: string;
    readonly file: string;
    readonly line?: number;
  }[];
  /** The other actions that use it */
  readonly actions: readonly {
    readonly name: string;
    readonly file: string;
    readonly line: number;
  }[];
  readonly programs: readonly {
    readonly file: string;
    readonly places: readonly TouchedPlace[];
    /** For a file: the other files of the program that name it, such as its stylesheet */
    readonly through: readonly string[];
  }[];
}

const pathOf = ({ document }: { readonly document: LangiumDocument }): string =>
  document.uri.fsPath;
const lineOf = (node: AstNode): number => (node.$cstNode?.range.start.line ?? 0) + 1;
const fileNamed = (node: AstNode): string => AstUtils.getDocument(node).uri.fsPath;

const inOrder = (files: Iterable<ProjectFile>): ProjectFile[] =>
  [...files].sort((a, b) => (pathOf(a) < pathOf(b) ? -1 : 1));
const programsOf = (project: Project) =>
  inOrder(project.files.values()).filter(({ root }) => isProgram(root));

/** Who uses these actions: the places outside an action, and the actions in between */
function usersOf(project: Project, targets: readonly ActionDefinition[]) {
  const used = new Set<ActionDefinition>(targets);
  // A class or selector can have the name of an action
  const isCss = (node: AstNode) =>
    !!node.$container &&
    [...cssStringsOf(node.$container)].some(({ token }) => token.offset === node.$cstNode?.offset);
  const places: AstNode[] = [];
  // Also while it grows: an action that uses one is used itself
  for (const action of used) {
    const home = AstUtils.getDocument(action).uri.toString();
    for (const file of inOrder(project.files.values())) {
      const reachesIt = project
        .reached(file)
        .some(({ document }) => document.uri.toString() === home);
      if (!reachesIt) continue;
      for (const node of file.nodes) {
        const uses =
          (isOperationCall(node) && node.operationName.ref === action) ||
          // `startAction("…")`, or the action that a controller starts
          (isStringLiteral(node) &&
            listedActionName(node.value).name === action.name &&
            !isCss(node));
        if (!uses) continue;
        const around = AstUtils.getContainerOfType(node, isActionDefinition);
        if (around) used.add(around);
        else places.push(node);
      }
    }
  }
  return { places, actions: [...used].filter(action => !targets.includes(action)) };
}

/** A place, named by the event or statement of the program that it is in */
function placeOf(node: AstNode): TouchedPlace {
  let statement = node;
  while (
    statement.$container &&
    !isInteractionStatement(statement) &&
    !isProgram(statement.$container) &&
    !isLibrary(statement.$container) &&
    !isTimeline(statement.$container)
  ) {
    statement = statement.$container;
  }
  const [first] = (statement.$cstNode?.text ?? '').split(/\r?\n/);
  const text = first.replace(/\s*[[{]\s*$/, '');
  const timeline = AstUtils.getContainerOfType(node, isTimeline);
  return {
    file: fileNamed(node),
    line: lineOf(node),
    text: text.length > 90 ? `${text.slice(0, 89)}…` : text,
    ...(timeline && timeline !== node ? { timeline: timeline.name } : {}),
  };
}

const isSame = (a: string, b: string) => path.relative(a, b) === '';

export function projectGraph(documents: Iterable<LangiumDocument>, read?: ReadText): ProjectGraph {
  const project = openProject(documents, read);
  const programs = programsOf(project);
  const libraries = inOrder(project.files.values()).filter(({ root }) => isLibrary(root));
  const reached = new Map(programs.map(program => [program, project.reached(program)]));
  const placed = (node: AstNode & { readonly name: string }) => ({
    name: node.name,
    file: fileNamed(node),
    line: lineOf(node),
  });
  const nodes = inOrder(project.files.values()).flatMap(file => file.nodes);
  return {
    actions: nodes
      .filter(isAnyAction)
      .filter(({ name }) => name)
      .map(action => ({ ...placed(action), ...sizeOf(action) }))
      .sort((a, b) => b.operations - a.operations),
    timelines: nodes
      .filter(isTimeline)
      .filter(({ name }) => name)
      .map(timeline => ({
        ...placed(timeline),
        events: timeline.events.reduce(
          (sum, event) => sum + (isSequenceBlock(event) ? event.items.length : 1),
          0
        ),
      }))
      .sort((a, b) => b.events - a.events),
    programs: programs.map(program => {
      const own = reached.get(program)!.filter(file => file !== program);
      return {
        file: pathOf(program),
        libraries: inOrder(own).map(pathOf),
        files: [...programFiles(pathOf(program), project.read).keys()]
          .filter(file => !file.endsWith('.eligian') && fs.existsSync(file))
          .sort(),
      };
    }),
    libraries: libraries.map(library => ({
      file: pathOf(library),
      programs: programs.filter(program => reached.get(program)!.includes(library)).map(pathOf),
      actions: library.nodes
        .filter(isActionDefinition)
        .filter(({ name, visibility }) => name && !visibility)
        .map(action => ({
          name: action.name,
          line: lineOf(action),
          programs: [...new Set(usersOf(project, [action]).places.map(fileNamed))].sort(),
        })),
    })),
  };
}

/**
 * What a change of an action, a library, a program or another file touches.
 *
 * @param asked the name of an action, or the absolute path of a file
 */
export function touchesOf(
  documents: Iterable<LangiumDocument>,
  asked: { readonly name?: string; readonly file?: string },
  read?: ReadText
): Touches {
  const project = openProject(documents, read);
  const programs = programsOf(project);
  const files = inOrder(project.files.values());
  const byProgram = (places: readonly TouchedPlace[], through: ReadonlyMap<string, string[]>) =>
    programs
      .map(pathOf)
      .map(file => ({
        file,
        places: places.filter(place => isSame(place.file, file)),
        through: through.get(file) ?? [],
      }))
      .filter(program => program.places.length > 0 || through.has(program.file));
  const described = (action: ActionDefinition) => ({
    name: action.name,
    file: fileNamed(action),
    line: lineOf(action),
  });

  if (asked.file === undefined) {
    const targets = files
      .flatMap(({ nodes }) => nodes.filter(isActionDefinition))
      .filter(({ name }) => name === asked.name);
    const { places, actions } = usersOf(project, targets);
    return {
      found: targets.map(action => ({ kind: 'action' as const, ...described(action) })),
      actions: actions.map(described),
      programs: byProgram(places.map(placeOf), new Map()),
    };
  }

  const askedFile = asked.file;
  const target = files.find(file => isSame(pathOf(file), askedFile));
  const name = path.basename(askedFile);
  if (target) {
    const own = target.nodes.filter(isActionDefinition);
    const { places, actions } = usersOf(project, own);
    const reaching = programs.filter(program => project.reached(program).includes(target));
    return {
      found: [{ kind: isLibrary(target.root) ? 'library' : 'program', name, file: askedFile }],
      actions: actions.filter(action => !own.includes(action)).map(described),
      programs: byProgram(
        places.map(placeOf),
        new Map(reaching.map(program => [pathOf(program), []]))
      ),
    };
  }

  // Another file: where its address is, in the programs that reach it
  const reaching = programs.filter(program =>
    [...programFiles(pathOf(program), project.read).keys()].some(file => isSame(file, askedFile))
  );
  const names = (node: AstNode, from: readonly ProjectFile[]): boolean => {
    const written = isStringLiteral(node)
      ? node.value
      : ((node as { path?: unknown; source?: unknown }).path ??
        (node as { source?: unknown }).source);
    return (
      typeof written === 'string' &&
      from.some(file => isSame(path.resolve(path.dirname(pathOf(file)), written), askedFile))
    );
  };
  const naming = new Map(
    reaching.map(program => [
      program,
      project
        .reached(program)
        .flatMap(file => file.nodes.filter(node => names(node, [file, program]))),
    ])
  );
  const all = [...new Set([...naming.values()].flat())];
  const around = new Set(
    all.flatMap(node => AstUtils.getContainerOfType(node, isActionDefinition) ?? [])
  );
  const users = usersOf(project, [...around]);
  const direct = all.filter(node => !AstUtils.getContainerOfType(node, isActionDefinition));
  return {
    found: reaching.length > 0 ? [{ kind: 'file', name, file: askedFile }] : [],
    actions: [...around, ...users.actions].map(described),
    programs: byProgram(
      [...direct, ...users.places].map(placeOf),
      new Map(
        reaching.map(program => [
          pathOf(program),
          [...programFiles(pathOf(program), project.read)]
            .filter(([file, text]) => text !== undefined && !file.endsWith('.eligian'))
            .map(([file]) => file)
            .filter(file => !isSame(file, askedFile))
            .filter(file =>
              [...programFiles(file, project.read).keys()].some(each => isSame(each, askedFile))
            ),
        ])
      )
    ),
  };
}

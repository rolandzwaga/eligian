/** Actions in the wrong place (spec 069 phase 3): what programs should share, and what they do not. */
import { type AstNode, type LangiumDocument, UriUtils } from 'langium';
import {
  type ActionDefinition,
  isActionDefinition,
  isEndableActionDefinition,
  isLibrary,
  isProgram,
} from '../generated/ast.js';
import { placesText } from './places.js';
import type { Project, ProjectFile } from './project.js';
import { spanOf } from './removal.js';
import type { Found, ProjectRule } from './rule.js';

/** What an action does, without its name, its comments and its white space */
export function contentOf(action: ActionDefinition): string {
  const text = (nodes: readonly AstNode[]) =>
    nodes.map(node => (node.$cstNode ? tokensOf(node.$cstNode.text) : '')).join('\n');
  const blocks = isEndableActionDefinition(action)
    ? [action.startOperations, action.endOperations]
    : [action.operations];
  return [action.parameters, ...blocks].map(text).join('\n][\n');
}

/** A text with one space between its parts; what is in quotes stays as it is */
const tokensOf = (text: string): string =>
  text.replace(
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|\/\/[^\r\n]*|\/\*[\s\S]*?\*\/|\s+/g,
    (_, quoted?: string) => quoted ?? ' '
  );

const operationsIn = (action: ActionDefinition): number =>
  isEndableActionDefinition(action)
    ? action.startOperations.length + action.endOperations.length
    : action.operations.length;

interface Placed {
  readonly document: LangiumDocument;
  readonly action: ActionDefinition;
}

/** The actions of programs that another program has too, per content. One operation is no content. */
export function sameActions(files: readonly ProjectFile[]): readonly (readonly Placed[])[] {
  const byContent = new Map<string, Placed[]>();
  for (const { document, root, nodes } of files) {
    if (!isProgram(root)) continue;
    for (const action of nodes.filter(isActionDefinition)) {
      if (operationsIn(action) < 2) continue;
      const content = contentOf(action);
      byContent.set(content, [...(byContent.get(content) ?? []), { document, action }]);
    }
  }
  return [...byContent.values()].filter(
    placed => new Set(placed.map(({ document }) => document)).size > 1
  );
}

const nameOf = (action: ActionDefinition): Found['at'] => {
  const { offset, end } = spanOf(action);
  const text = action.$cstNode?.text ?? '';
  const at = new RegExp(`\\b${action.name}\\b`).exec(text)?.index;
  return at === undefined
    ? { offset, end }
    : { offset: offset + at, end: offset + at + action.name.length };
};

const sameAction: ProjectRule = {
  code: 'same-action',
  severity: 'info',
  findIn: ({ files }) =>
    sameActions(files).map(([{ document, action }, ...others]) => ({
      document,
      message:
        `The action '${action.name}' is also at ` +
        `${placesText(
          document,
          others.map(other => other.action)
        )}: a library can have it for all of them`,
      at: nameOf(action),
    })),
};

/** The files that import the action, and the ones that only import its library */
function importersOf(project: Project, library: ProjectFile, name: string) {
  const importers = [...project.files.values()].filter(file =>
    file.imports.some(node => project.libraryOf(file, node) === library)
  );
  const users = importers.filter(file =>
    file.imports.some(
      node =>
        project.libraryOf(file, node) === library &&
        node.actions.some(({ action }) => action.$refText === name)
    )
  );
  return { importers, users };
}

/** Only of a library that programs share: one that a single program has is a way to order its code. */
const actionForOneProgram: ProjectRule = {
  code: 'action-for-one-program',
  severity: 'info',
  needsProject: true,
  findIn: ({ files, project }) =>
    files.flatMap(library => {
      const { root, document, names } = library;
      if (!isLibrary(root)) return [];
      return root.actions.flatMap(action => {
        if (!action.name || action.visibility || names.calls.has(action.name)) return [];
        const { importers, users } = importersOf(project, library, action.name);
        if (importers.length < 2 || users.length !== 1 || !isProgram(users[0].root)) return [];
        const program = UriUtils.basename(users[0].document.uri);
        return [
          {
            document,
            message: `Only ${program} uses the action '${action.name}', and ${importers.length} files share this library: it can move there`,
            at: nameOf(action),
          },
        ];
      });
    }),
};

export const STRUCTURE_RULES: readonly ProjectRule[] = [sameAction, actionForOneProgram];

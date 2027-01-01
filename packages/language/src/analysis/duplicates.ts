/**
 * Operations that are written more than once (spec 069 phase 3): at least three in a row of the same
 * shape, where only values differ. The longest repeat is reported once, at its first place, and what
 * it covers is no part of a shorter one. A row of one single operation is no repeat: `addClass`
 * three times has nothing to share.
 */
import type { AstNode, LangiumDocument } from 'langium';
import { getOperationSignature } from '../compiler/operations/index.js';
import {
  isExpression,
  isLibrary,
  isMessageCall,
  isObjectLiteral,
  isOperationCall,
  isOperationStatement,
  isProgram,
  type OperationStatement,
} from '../generated/ast.js';
import { listed, placesText } from './places.js';
import type { ProjectFile } from './project.js';
import { spanOf } from './removal.js';
import type { ProjectRule } from './rule.js';
import { sameActions } from './structure.js';

/** Fewer have nothing to gain from an action of their own */
export const SHORTEST_REPEAT = 3;

/** A value in a statement: where the same statement elsewhere can have another one */
interface Value {
  /** What it is, for a reader: `selector` of `selectElement` */
  readonly name: string;
  readonly text: string;
}

interface Shape {
  /** The same for two statements that only differ in their values */
  readonly key: string;
  readonly values: readonly Value[];
}

/** Properties with a word of the language in them; other texts are values */
const KEYWORDS: ReadonlySet<string> = new Set(['$type', 'verb', 'event', 'play']);

const isNode = (value: unknown): value is AstNode =>
  typeof value === 'object' && value !== null && '$type' in value;

function shapeOf(node: AstNode): Shape {
  const values: Value[] = [];
  const value = (name: string, text: string) => {
    values.push({ name, text });
    return '_';
  };
  const ofExpression = (expression: AstNode, name: string): string => {
    if (!isObjectLiteral(expression)) return value(name, expression.$cstNode?.text ?? '');
    const properties = expression.properties.map(
      ({ key, value: item }) => `${key}:${ofExpression(item, `${key}`)}`
    );
    return `{${properties.join()}}`;
  };
  const visit = (visited: AstNode): string => {
    if (isOperationCall(visited) || isMessageCall(visited)) {
      const name = isOperationCall(visited)
        ? visited.operationName?.$refText
        : visited.message?.$refText;
      const action = isOperationCall(visited) ? visited.operationName?.ref : visited.message?.ref;
      const parameters =
        action?.parameters ?? getOperationSignature(name, visited)?.parameters ?? [];
      const args = visited.args.map((arg, i) => ofExpression(arg, parameters[i]?.name ?? name));
      return `${name}(${args.join()})`;
    }
    const parts = Object.entries(visited).flatMap(([property, item]): string[] => {
      if (property.startsWith('$') && property !== '$type') return [];
      if (Array.isArray(item)) return [`${property}:[${item.filter(isNode).map(visit).join()}]`];
      if (isExpression(item)) return [`${property}:${ofExpression(item, property)}`];
      if (isNode(item)) return [`${property}:${visit(item)}`];
      if (item === undefined) return [];
      return [
        `${property}:${KEYWORDS.has(property) ? String(item) : value(property, String(item))}`,
      ];
    });
    return `{${parts.join()}}`;
  };
  return { key: visit(node), values };
}

/** Statements that follow each other, and the file they are in */
interface Row {
  readonly document: LangiumDocument;
  readonly statements: readonly OperationStatement[];
  readonly shapes: readonly Shape[];
}

interface Place {
  readonly row: Row;
  readonly from: number;
}

export interface Repeat {
  readonly length: number;
  /** In the order of the files, and from top to bottom */
  readonly places: readonly Place[];
  /** The names of the values that are not the same everywhere */
  readonly differs: readonly string[];
}

function rowsOf(document: LangiumDocument, nodes: readonly AstNode[]): Row[] {
  const lists = new Set<readonly OperationStatement[]>();
  for (const node of nodes) {
    const { $container: container, $containerProperty: property } = node;
    if (!isOperationStatement(node) || !container || isProgram(container) || isLibrary(container)) {
      continue;
    }
    const list = (container as unknown as Record<string, unknown>)[property!];
    if (Array.isArray(list)) lists.add(list);
  }
  return [...lists]
    .filter(({ length }) => length >= SHORTEST_REPEAT)
    .map(statements => ({ document, statements, shapes: statements.map(shapeOf) }));
}

function differencesOf(places: readonly Place[], length: number): readonly string[] {
  const valuesAt = ({ row, from }: Place) =>
    row.shapes.slice(from, from + length).flatMap(({ values }) => values);
  const [first, ...others] = places.map(valuesAt);
  return first
    .filter(({ text }, i) => others.some(values => values[i].text !== text))
    .map(({ name }) => name);
}

/** Every repeat in these files, the longest first. An action that two programs have is one place. */
export function repeatsIn(files: readonly ProjectFile[]): readonly Repeat[] {
  const copies = new Set<AstNode | undefined>(
    sameActions(files).flatMap(([, ...others]) => others.map(({ action }) => action))
  );
  const rows = files
    .flatMap(({ document, nodes }) => rowsOf(document, nodes))
    .filter(({ statements }) => !copies.has(statements[0].$container));
  const taken = new Map(rows.map(row => [row, new Set<number>()]));
  const isFree = ({ row, from }: Place, length: number): boolean => {
    const used = taken.get(row)!;
    for (let i = from; i < from + length; i++) if (used.has(i)) return false;
    return true;
  };
  const take = ({ row, from }: Place, length: number) => {
    for (let i = from; i < from + length; i++) taken.get(row)!.add(i);
  };

  const repeats: Repeat[] = [];
  const longest = Math.max(0, ...rows.map(({ shapes }) => shapes.length));
  for (let length = longest; length >= SHORTEST_REPEAT; length--) {
    const places = new Map<string, Place[]>();
    for (const row of rows) {
      for (let from = 0; from + length <= row.shapes.length; from++) {
        const keys = row.shapes.slice(from, from + length).map(({ key }) => key);
        if (new Set(keys).size === 1) continue;
        const same = keys.join('\n');
        places.set(same, [...(places.get(same) ?? []), { row, from }]);
      }
    }
    for (const candidates of places.values()) {
      if (candidates.length < 2) continue;
      const chosen = candidates.filter(place => {
        if (!isFree(place, length)) return false;
        take(place, length);
        return true;
      });
      if (chosen.length >= 2) {
        repeats.push({ length, places: chosen, differs: differencesOf(chosen, length) });
      } else {
        for (const { row, from } of chosen) {
          for (let i = from; i < from + length; i++) taken.get(row)!.delete(i);
        }
      }
    }
  }
  return repeats;
}

export const repeatedOperations: ProjectRule = {
  code: 'repeated-operations',
  severity: 'info',
  findIn: ({ files }) =>
    repeatsIn(files).map(({ length, places, differs }) => {
      const [first, ...others] = places.map(({ row, from }) => row.statements[from]);
      const { row, from } = places[0];
      const names = [...new Set(differs)].map(name => `'${name}'`);
      const difference =
        names.length === 0
          ? 'word for word'
          : `with another value for ${listed(names.length > 5 ? [...names.slice(0, 4), 'more'] : names)}`;
      return {
        document: row.document,
        message:
          `These ${length} operations are also at ${placesText(row.document, others)}, ` +
          `${difference}: one action can do them`,
        at: { offset: spanOf(first).offset, end: spanOf(row.statements[from + length - 1]).end },
      };
    }),
};

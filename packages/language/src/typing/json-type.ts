/** The type of a JSON file (spec 070, phase 7): what is in the file now, without the values. */
import { readFileSync, statSync } from 'node:fs';
import * as path from 'node:path';
import { isLocalAddress, splitAddress } from '@eligian/shared-utils';
import { type AstNode, AstUtils } from 'langium';
import { type Expression, isProgram } from '../generated/ast.js';
import { typeOf } from './expression-types.js';
import { ANY, base, type Field, LIST, listOf, type Type, union } from './types.js';

type Fields = Readonly<Record<string, Field>>;

const fieldsOf = (type: Type): Fields | undefined =>
  type.kind === 'object' ? type.fields : undefined;

/** One type for the items of a list: objects become one, with optional what only some have. */
function joined(types: readonly Type[]): Type {
  const objects = types.map(fieldsOf).filter(fields => fields !== undefined);
  const lists = types.flatMap(type => (type.kind === 'list' ? [type.of] : []));
  const others = types.filter(type => !fieldsOf(type) && type.kind !== 'list');
  const items = lists.flatMap(of => (of ? [of] : []));
  return union([
    ...others,
    ...(lists.length > 0 ? [items.length > 0 ? listOf(joined(items)) : LIST] : []),
    ...(objects.length > 0 ? [{ kind: 'object' as const, fields: joinedFields(objects) }] : []),
  ]);
}

function joinedFields(objects: readonly Fields[]): Fields {
  const byName = new Map<string, Field[]>();
  for (const fields of objects) {
    for (const [name, field] of Object.entries(fields)) {
      const found = byName.get(name);
      if (found) found.push(field);
      else byName.set(name, [field]);
    }
  }
  return Object.fromEntries(
    [...byName].map(([name, fields]) => [
      name,
      {
        type: joined(fields.map(({ type }) => type)),
        ...(fields.length < objects.length || fields.some(({ optional }) => optional)
          ? { optional: true }
          : {}),
      },
    ])
  );
}

/** The type of a value that came from JSON. `null` can become anything: it says nothing. */
export function jsonValueType(value: unknown): Type {
  if (Array.isArray(value)) {
    return value.length === 0 ? LIST : listOf(joined(value.map(jsonValueType)));
  }
  switch (typeof value) {
    case 'string':
    case 'number':
    case 'boolean':
      return base(typeof value as 'string' | 'number' | 'boolean');
    case 'object':
      return value === null
        ? ANY
        : {
            kind: 'object',
            fields: Object.fromEntries(
              Object.entries(value).map(([name, field]) => [name, { type: jsonValueType(field) }])
            ),
          };
    default:
      return ANY;
  }
}

/** From the extension to the language server: a JSON file changed */
export const DATA_FILES_NOTIFICATION = 'eligian/dataFiles';

const known = new Map<string, { readonly stamp: string; readonly type: Type }>();

/** The file that `address` is, when it is one of the program in which it is written at `at` */
function programFileAt(address: string, at: AstNode): string | undefined {
  const document = AstUtils.getDocument(at);
  return isLocalAddress(address) &&
    document.uri.scheme === 'file' &&
    isProgram(document.parseResult.value)
    ? path.resolve(path.dirname(document.uri.fsPath), splitAddress(address).file)
    : undefined;
}

/** Why the file is no JSON; undefined when it is, or when it cannot be read */
export function jsonProblem(address: string, at: AstNode): string | undefined {
  const file = programFileAt(address, at);
  if (!file) return undefined;
  let content: string;
  try {
    content = readFileSync(file, 'utf-8');
  } catch {
    return undefined; // `asset-file-missing`
  }
  try {
    JSON.parse(content);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

/** `any` for a file that cannot be read, or that is no JSON: that has checks of its own */
function jsonFileType(file: string): Type {
  try {
    const { mtimeMs, size } = statSync(file);
    const stamp = `${mtimeMs}:${size}`;
    const before = known.get(file);
    if (before?.stamp === stamp) return before.type;
    const type = jsonValueType(JSON.parse(readFileSync(file, 'utf-8')));
    known.set(file, { stamp, type });
    return type;
  } catch {
    return ANY;
  }
}

/**
 * What `loadJson(url)` gives: the type of the file, when its address is known and it is a file of
 * the program. In a library it is `any`: an address is relative to the program that imports it.
 */
export function loadedJsonType(url: Expression | undefined, at: AstNode): Type {
  const address = typeOf(url);
  const file =
    address.kind === 'literal' && typeof address.value === 'string'
      ? programFileAt(address.value, at)
      : undefined;
  return file === undefined ? ANY : jsonFileType(file);
}

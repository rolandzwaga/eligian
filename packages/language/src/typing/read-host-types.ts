/**
 * The types of a host module, from the TypeScript 7 compiler (spec 070, phase 6). Node only.
 *
 * The module is read as a program of its own, with fixed options, and not through the tsconfig.json
 * around it: that would load the whole project, it may not have the module, and esbuild, which
 * bundles the module, finds its imports in its own way too. What cannot be found or has no
 * counterpart in Eligian is `any`, which is silent.
 */
import { existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Checker, Symbol as TsSymbol, Type as TsType } from 'typescript/async';
import type { HostSignatureTypes, HostTypes, HostTypesReader } from './host-types.js';
import { ANY, base, type Field, listOf, literal, type Type, union } from './types.js';

type TypeScript = typeof import('typescript/async');
type Fields = Readonly<Record<string, Field>>;

/** Deeper than this nothing is checked: a type can contain itself */
const MAX_DEPTH = 5;
/** When the compiler crashes its answer never comes */
const TIMEOUT_MS = 10_000;

/** `ModuleKind.Preserve`, `ModuleResolutionKind.Bundler`, `ScriptTarget.ESNext`, `JsxEmit.Preserve` */
const OPTIONS = {
  allowJs: true,
  checkJs: true,
  jsx: 1,
  module: 200,
  moduleResolution: 100,
  noEmit: true,
  skipLibCheck: true,
  strict: true,
  target: 99,
  types: [],
};

const isMissing = (type: TsType): boolean =>
  type.isIntrinsicType() && ['undefined', 'void'].includes(type.intrinsicName);

async function unionMembers(type: TsType): Promise<readonly TsType[]> {
  return type.isUnionType() ? type.getTypes() : [type];
}

/** `true | false` as the one type that it is */
function joined(types: readonly Type[]): Type {
  const isLiteral = (value: boolean) => (type: Type) =>
    type.kind === 'literal' && type.value === value;
  const both = types.some(isLiteral(true)) && types.some(isLiteral(false));
  return union(
    both
      ? [
          ...types.filter(type => !isLiteral(true)(type) && !isLiteral(false)(type)),
          base('boolean'),
        ]
      : types
  );
}

/** The type in Eligian's terms */
async function converted(type: TsType, checker: Checker, depth = 0): Promise<Type> {
  if (depth > MAX_DEPTH || type.isErrorType()) return ANY;
  if (type.isUnionType()) {
    const members = await type.getTypes();
    // `null` has no type here, and a parameter that may be left out is not one that is `undefined`
    const written = members.filter(
      member => !isMissing(member) && !(member.isIntrinsicType() && member.intrinsicName === 'null')
    );
    if (written.length === 0) return ANY;
    return joined(await Promise.all(written.map(each => converted(each, checker, depth))));
  }
  if (type.isLiteralType()) {
    return typeof type.value === 'bigint' ? ANY : literal(type.value);
  }
  if (type.isTemplateLiteralType()) return base('string');
  if (type.isIntrinsicType()) {
    const { intrinsicName } = type;
    return intrinsicName === 'string' || intrinsicName === 'number' || intrinsicName === 'boolean'
      ? base(intrinsicName)
      : ANY;
  }
  if (!type.isObjectType() && !type.isIntersectionType()) return ANY;
  const item = await type.getNumberIndexType();
  if (item) {
    const name = (await type.getSymbol())?.name;
    const isList = type.isTupleType() || name === 'Array' || name === 'ReadonlyArray';
    return isList ? listOf(await converted(item, checker, depth + 1)) : ANY;
  }
  const fields = await closedFields(type, checker, depth);
  return fields ? { kind: 'object', fields } : ANY;
}

/** The fields of an object type; undefined when it can have others, or is more than its fields */
async function closedFields(
  type: TsType,
  checker: Checker,
  depth: number
): Promise<Fields | undefined> {
  if (!type.isObjectType() && !type.isIntersectionType()) return undefined;
  const [indexes, calls, constructs, properties] = await Promise.all([
    type.getIndexInfos(),
    type.getCallSignatures(),
    type.getConstructSignatures(),
    checker.getPropertiesOfType(type),
  ]);
  if (indexes.length + calls.length + constructs.length > 0 || properties.length === 0) {
    return undefined;
  }
  const types = await checker.getTypeOfSymbol(properties);
  // An object with methods (an element, a date, a jQuery object) is no data
  const methods = await Promise.all(types.map(each => each.getCallSignatures()));
  if (methods.some(signatures => signatures.length > 0)) return undefined;
  const fields = await Promise.all(
    properties.map(async ({ name }, index): Promise<[string, Field]> => {
      const members = await unionMembers(types[index]);
      return [
        name,
        {
          type: await converted(types[index], checker, depth + 1),
          ...(members.some(isMissing) ? { optional: true } : {}),
        },
      ];
    })
  );
  return Object.fromEntries(fields);
}

/** What the first parameter of a function takes; undefined when that can be anything */
async function takenBy(type: TsType, checker: Checker): Promise<Fields | undefined> {
  const signatures = await type.getCallSignatures();
  if (signatures.length !== 1) return undefined;
  const [parameter] = await signatures[0].getParameters();
  if (!parameter) return undefined;
  return closedFields(await checker.getTypeOfSymbol(parameter), checker, 0);
}

/** The fields of what a function returns, also by a promise */
async function givenBy(type: TsType, checker: Checker): Promise<Fields | undefined> {
  const signatures = await type.getCallSignatures();
  if (signatures.length !== 1) return undefined;
  const returned = await unionMembers(await signatures[0].getReturnType());
  const each = await Promise.all(
    returned.map(async member => {
      const isPromise = (await member.getSymbol())?.name === 'Promise';
      const [value] = isPromise ? await checker.getTypeArguments(member as never) : [member];
      return value && closedFields(value, checker, 0);
    })
  );
  const [first, ...others] = each;
  // `Promise<T> | T` is one thing twice; other unions are not worked out
  const isOne = others.every(other => JSON.stringify(other) === JSON.stringify(first));
  return isOne ? first : undefined;
}

const operationTypes = async (type: TsType, checker: Checker): Promise<HostSignatureTypes> => {
  const [takes, gives] = await Promise.all([takenBy(type, checker), givenBy(type, checker)]);
  return { ...(takes && { takes }), ...(gives && { gives }) };
};

/** The operation data of a controller goes to its `init` */
async function controllerTypes(type: TsType, checker: Checker): Promise<HostSignatureTypes> {
  const [signature] = await type.getConstructSignatures();
  const init = signature && (await (await signature.getReturnType()).getProperty('init'));
  const takes = init && (await takenBy(await checker.getTypeOfSymbol(init), checker));
  return takes ? { takes } : {};
}

const nothing = async (): Promise<HostSignatureTypes> => ({});

/** Each thing in an exported object like `operations`; undefined when it can have others */
async function exportedKind(
  exported: TsSymbol | undefined,
  checker: Checker,
  typesOf: (type: TsType, checker: Checker) => Promise<HostSignatureTypes>
): Promise<Readonly<Record<string, HostSignatureTypes>> | undefined> {
  if (!exported) return {};
  const type = await checker.getTypeOfSymbol(exported);
  if (type.isErrorType() || !type.isObjectType()) return undefined;
  if ((await type.getIndexInfos()).length > 0) return undefined;
  const properties = await checker.getPropertiesOfType(type);
  return Object.fromEntries(
    await Promise.all(
      properties.map(async property => [
        property.name,
        await typesOf(await checker.getTypeOfSymbol(property), checker),
      ])
    )
  );
}

interface Reading {
  readonly types: HostTypes | undefined;
  /** The module and the files of the project that it imports */
  readonly files: readonly string[];
}

async function readModule(typescript: TypeScript, modulePath: string): Promise<Reading> {
  const api = new typescript.API({ cwd: path.dirname(modulePath) });
  try {
    const snapshot = await api.createSnapshot({
      createPrograms: [{ rootFiles: [modulePath], compilerOptions: OPTIONS }],
    });
    const [program] = snapshot.operation.createdPrograms;
    const files = (await program.getSourceFileNames()).filter(
      file => !file.includes('/node_modules/') && existsSync(file)
    );
    const checker = program.getProject().checker;
    const module = await checker.getSymbolOfSourceFile(modulePath);
    const exported = module ? await checker.getExportsOfModule(module) : [];
    if (exported.length === 0) return { types: undefined, files };
    const kind = (name: string, typesOf = nothing as typeof operationTypes) =>
      exportedKind(
        exported.find(each => each.name === name),
        checker,
        typesOf
      );
    const [operations, controllers, functions, renderers, choreographies] = await Promise.all([
      kind('operations', operationTypes),
      kind('controllers', controllerTypes),
      kind('functions'),
      kind('renderers'),
      kind('choreographies'),
    ]);
    return {
      types: {
        ...(operations && { operations }),
        ...(controllers && { controllers }),
        ...(functions && { functions }),
        ...(renderers && { renderers }),
        ...(choreographies && { choreographies }),
        setup: exported.some(({ name }) => name === 'setup'),
      },
      files,
    };
  } finally {
    await api.close();
  }
}

/** TypeScript as seen from the first of `places` that has a version with this interface (7.1) */
async function findTypeScript(places: readonly string[]): Promise<TypeScript | undefined> {
  for (const place of places) {
    try {
      const file = createRequire(place).resolve('typescript/async');
      return (await import(/* @vite-ignore */ pathToFileURL(file).href)) as TypeScript;
    } catch {
      // No TypeScript there, or an older one: the next place
    }
  }
  return undefined;
}

/** The `eligian` that the project of `modulePath` has installed, which brings TypeScript along */
export function installedEligian(modulePath: string): readonly string[] {
  try {
    return [createRequire(modulePath).resolve('eligian/package.json')];
  } catch {
    return [];
  }
}

const stampOf = (files: readonly string[]): string =>
  files.map(file => `${file}:${existsSync(file) ? statSync(file).mtimeMs : '-'}`).join('\n');

/**
 * Reads host modules with the TypeScript found from one of the places that `placesFor` gives for a
 * module (files or directories, as `createRequire` takes them). What was read stays until the
 * module, or a file that it imports, changes.
 */
export function createHostTypesReader(
  placesFor: (modulePath: string) => readonly string[]
): HostTypesReader {
  const readings = new Map<string, { readonly reading: Reading; readonly stamp: string }>();
  return async modulePath => {
    if (!existsSync(modulePath)) return undefined;
    const before = readings.get(modulePath);
    if (before && stampOf(before.reading.files) === before.stamp) return before.reading.types;
    const typescript = await findTypeScript(placesFor(modulePath));
    if (!typescript) return undefined;
    let timer: NodeJS.Timeout | undefined;
    const tooLong = new Promise<undefined>(resolve => {
      timer = setTimeout(() => resolve(undefined), TIMEOUT_MS);
    });
    try {
      const reading = await Promise.race([readModule(typescript, modulePath), tooLong]);
      if (reading) readings.set(modulePath, { reading, stamp: stampOf(reading.files) });
      return reading?.types;
    } catch {
      // Types are a help, never a condition: without them the declarations are all there is
      return undefined;
    } finally {
      clearTimeout(timer);
    }
  };
}

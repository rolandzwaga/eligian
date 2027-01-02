/**
 * Host operations, controllers, functions, renderers (audit idea #24;
 * renderers: spec 060 phase 3), choreographies and the engine `setup` (Eligius
 * 4.7): the declarations of a program's `extensions "./host.ts" { … }` import.
 *
 * Eligian learns their signatures from the declarations, so a host operation
 * is validated, completed and compiled like a built-in one. The lookups
 * (getOperationSignature, hasOperation, …) take an AST node as context: the
 * declarations of its program apply.
 */
import type { HostNames } from '@eligian/shared-utils/host-module';
import { type AstNode, AstUtils } from 'langium';
import {
  type ControllerMetadata,
  getController,
} from '../../completion/metadata/controllers.generated.js';
import {
  type ExtensionsImport,
  type HostChoreography,
  type HostController,
  type HostFunction,
  type HostOperation,
  type HostParameter,
  type HostRenderer,
  isExtensionsImport,
  isHostChoreography,
  isHostController,
  isHostFunction,
  isHostOperation,
  isHostRenderer,
  isHostSetup,
  isProgram,
  type Program,
} from '../../generated/ast.js';
import { hostTypesOf } from '../../typing/host-types.js';
import { ANY, annotated, type Field, jsonType, members, type Type } from '../../typing/types.js';
import type { OperationParameter, OperationSignature, ParameterType } from './types.js';

/** The extensions import of the program containing `context`, if any. */
export function extensionsImportOf(context: AstNode | undefined): ExtensionsImport | undefined {
  const program = context && AstUtils.getContainerOfType(context, isProgram);
  return program ? extensionsImportOfProgram(program) : undefined;
}

export function extensionsImportOfProgram(program: Program): ExtensionsImport | undefined {
  return program.statements.find(isExtensionsImport);
}

/** The declarations with a name: while one is typed, it has none yet. */
const declarationsOf = (extensions: ExtensionsImport | undefined) =>
  (extensions?.declarations ?? []).filter(
    declaration => isHostSetup(declaration) || declaration.name
  );

export function hostOperations(context: AstNode | undefined): HostOperation[] {
  return declarationsOf(extensionsImportOf(context)).filter(isHostOperation);
}

export function hostControllers(context: AstNode | undefined): HostController[] {
  return declarationsOf(extensionsImportOf(context)).filter(isHostController);
}

export function hostFunctions(context: AstNode | undefined): HostFunction[] {
  return declarationsOf(extensionsImportOf(context)).filter(isHostFunction);
}

export function hostRenderers(context: AstNode | undefined): HostRenderer[] {
  return declarationsOf(extensionsImportOf(context)).filter(isHostRenderer);
}

export function hostChoreographies(context: AstNode | undefined): HostChoreography[] {
  return declarationsOf(extensionsImportOf(context)).filter(isHostChoreography);
}

const TYPES = {
  string: 'ParameterType:string',
  number: 'ParameterType:number',
  boolean: 'ParameterType:boolean',
  object: 'ParameterType:object',
  array: 'ParameterType:array',
} as const;

/** Any of the basic types when it is not known (an empty list would accept nothing) */
function parameterTypesOf(shape: Type | undefined): ParameterType[] {
  const types = (shape ? members(shape) : []).flatMap(type => {
    const json = jsonType(type);
    return json ? [TYPES[json]] : [];
  });
  return types.length > 0 ? [...new Set<ParameterType>(types)] : Object.values(TYPES);
}

type Fields = Readonly<Record<string, Field>>;

/** What the module says about the parameters and the result of a declaration */
const typesOf = (declaration: HostOperation | HostController) => {
  const types = hostTypesOf(AstUtils.getContainerOfType(declaration, isExtensionsImport));
  const kind = isHostOperation(declaration) ? types?.operations : types?.controllers;
  return kind?.[declaration.name];
};

/**
 * What the declaration of a host operation, or else its module, says that it leaves in
 * `$operationdata`. Undefined when that is not known: then it can be anything.
 */
export function hostResult(declaration: HostOperation): Fields | undefined {
  if (!declaration.result) return typesOf(declaration)?.gives;
  const written = annotated(declaration.result);
  return written.kind === 'object' ? written.fields : undefined;
}

function parameter(declaration: HostParameter, module: Fields | undefined): OperationParameter {
  const known = module?.[declaration.name]?.type;
  const shape = declaration.type ? annotated(declaration.type) : known === ANY ? undefined : known;
  return {
    name: declaration.name,
    type: parameterTypesOf(shape),
    ...(shape && { shape }),
    ...(shape && !declaration.type && { fromModule: true }),
    required: !declaration.optional,
    description: undefined,
  };
}

const signatures = new WeakMap<HostOperation | HostController, OperationSignature>();

/** A host operation or controller declaration as an operation signature. */
export function hostSignature(declaration: HostOperation | HostController): OperationSignature {
  let signature = signatures.get(declaration);
  if (!signature) {
    const module = AstUtils.getContainerOfType(declaration, isExtensionsImport)?.path ?? '?';
    signature = {
      systemName: declaration.name,
      description: `${isHostOperation(declaration) ? 'Host operation' : 'Host controller'} from ${module}`,
      parameters: declaration.parameters
        .filter(({ name }) => name)
        .map(each => parameter(each, typesOf(declaration)?.takes)),
      dependencies: [],
      outputs: Object.entries((isHostOperation(declaration) && hostResult(declaration)) || {}).map(
        ([name, { type }]) => ({ name, type: parameterTypesOf(type), shape: type })
      ),
      category: 'Host',
    };
    signatures.set(declaration, signature);
  }
  return signature;
}

/** The host operation called `name` in the program of `context`. */
export function findHostOperation(
  name: string,
  context: AstNode | undefined
): HostOperation | undefined {
  return hostOperations(context).find(operation => operation.name === name);
}

/** The host controller called `name` in the program of `context`. */
export function findHostController(
  name: string,
  context: AstNode | undefined
): HostController | undefined {
  return hostControllers(context).find(controller => controller.name === name);
}

/** The host renderer called `name` in the program of `context`. */
export function findHostRenderer(
  name: string,
  context: AstNode | undefined
): HostRenderer | undefined {
  return hostRenderers(context).find(renderer => renderer.name === name);
}

/** The host choreography called `name` in the program of `context`. */
export function findHostChoreography(
  name: string,
  context: AstNode | undefined
): HostChoreography | undefined {
  return hostChoreographies(context).find(choreography => choreography.name === name);
}

/** What the bundler and the preview need: the module and the declared names. */
export interface HostModule extends HostNames {
  /** The import path as written (relative to the program) */
  readonly path: string;
  /** `setup` is declared: the module's `setup({ engine, eventbus })` runs before `engine.init()` */
  readonly setup: boolean;
}

export function hostModuleOf(program: Program): HostModule | undefined {
  const extensions = extensionsImportOfProgram(program);
  if (!extensions?.path) return undefined;
  const names = (kind: (d: unknown) => boolean) =>
    declarationsOf(extensions)
      .filter(kind)
      .map(d => (d as { name: string }).name);
  return {
    path: extensions.path,
    operations: names(isHostOperation),
    controllers: names(isHostController),
    functions: names(isHostFunction),
    renderers: names(isHostRenderer),
    choreographies: names(isHostChoreography),
    setup: extensions.declarations.some(isHostSetup),
  };
}

/**
 * The metadata of the controller `name`: an Eligius one, else a host
 * controller of the program of `context`.
 */
export function controllerMetadata(
  name: string,
  context: AstNode | undefined
): ControllerMetadata | undefined {
  const builtIn = getController(name);
  if (builtIn) return builtIn;
  const host = findHostController(name, context);
  if (!host) return undefined;
  const signature = hostSignature(host);
  return {
    name: host.name,
    description: signature.description,
    parameters: signature.parameters.map(p => ({
      name: p.name,
      type: typeof p.type[0] === 'string' ? p.type[0] : 'ParameterType:any',
      required: p.required,
    })),
    dependencies: ['selectedElement'],
  };
}

/**
 * The parameters of the controller `name` as an operation signature, for the
 * type checks: an Eligius one, else a host controller of the program of
 * `context`. Unlike `controllerMetadata` it keeps every type of a parameter.
 */
export function controllerSignature(
  name: string,
  context: AstNode | undefined
): OperationSignature | undefined {
  const builtIn = getController(name);
  if (!builtIn) {
    const host = findHostController(name, context);
    return host && hostSignature(host);
  }
  return {
    systemName: builtIn.name,
    description: builtIn.description,
    parameters: builtIn.parameters.map(p => ({
      name: p.name,
      // Several types are one string: 'ParameterType:array|ParameterType:string'
      type: typeof p.type === 'string' ? (p.type.split('|') as ParameterType[]) : p.type,
      shape: p.shape,
      number: p.number,
      required: p.required,
    })),
    dependencies: [],
    ...(builtIn.element && { element: builtIn.element }),
    outputs: [],
    category: 'Controller',
  };
}

/** Whether `name` is an Eligius controller or a host controller of the program of `context`. */
export function isKnownController(name: string, context: AstNode | undefined): boolean {
  return controllerMetadata(name, context) !== undefined;
}

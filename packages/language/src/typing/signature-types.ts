/** What the parameters of Eligius' operations and controllers, and of host code, ask for. */

import { PARAMETER_JSON_TYPES } from 'eligius/metadata';
import type { AstNode } from 'langium';
import { controllerSignature } from '../compiler/operations/host-operations.js';
import { getOperationSignature } from '../compiler/operations/index.js';
import { isConstantValueArray, type OperationSignature } from '../compiler/operations/types.js';
import { isStringLiteral, type OperationCall } from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import {
  ANY,
  type BaseName,
  base,
  literal,
  meaning,
  named,
  type TextKind,
  type Type,
  union,
} from './types.js';

/** They only exist while the presentation plays: a value of their JSON type is something else */
const RUNTIME_ONLY: ReadonlySet<string> = new Set([
  'jQuery',
  'RegExp',
  'Element',
  'Text',
  'Comment',
  'Document',
  'DocumentFragment',
]);

const TEXT_KINDS: Readonly<Record<string, TextKind>> = {
  selector: 'selector',
  className: 'className',
  labelId: 'labelId',
};

/** The type `ParameterType:<name>` of the metadata */
function metadataType(tag: string): Type {
  const name = tag.replace(/^ParameterType:/, '');
  // The content of an element (`setElementContent`): jQuery writes a number as its text
  if (name === 'Text') return union([{ kind: 'runtime', name }, base('number')]);
  if (RUNTIME_ONLY.has(name)) return { kind: 'runtime', name };
  const json = PARAMETER_JSON_TYPES[name as keyof typeof PARAMETER_JSON_TYPES];
  const text = TEXT_KINDS[name];
  return text && json === 'string' ? base(json as BaseName, text) : named(json ?? name);
}

const known = new WeakMap<OperationSignature, readonly Type[]>();

/** The type of each parameter of `signature` */
export function parameterTypes(signature: OperationSignature): readonly Type[] {
  const before = known.get(signature);
  if (before) return before;
  const types = signature.parameters.map(({ name, type, shape, number }): Type => {
    const id = `${signature.systemName}.${name}`;
    if (id === 'navigateToRoute.routeName') return base('string', 'route');
    if (isConstantValueArray(type)) return union(type.map(({ value }) => literal(value as string)));
    return meaning(shape ?? union(type.map(metadataType)), number);
  });
  known.set(signature, types);
  return types;
}

/** What `signature` leaves in `$operationdata` under the name `output` */
export function outputType(signature: OperationSignature, output: string): Type {
  const found = signature.outputs.find(({ name }) => name === output);
  if (!found) return ANY;
  return meaning(found.shape ?? union([found.type].flat().map(metadataType)), found.number);
}

/** What the arguments of a call are given to */
export interface Receiver {
  readonly signature: OperationSignature;
  /** The index of its first argument: 1 for a controller, whose name comes first */
  readonly from: number;
}

/** The operation or controller that `call` gives its arguments to; undefined when it is unknown. */
export function receiverOf(call: OperationCall, context: AstNode = call): Receiver | undefined {
  const name = getOperationCallName(call);
  if (name === 'addController') {
    const [controller] = call.args;
    const signature = isStringLiteral(controller)
      ? controllerSignature(controller.value, context)
      : undefined;
    return signature && { signature, from: 1 };
  }
  const signature = getOperationSignature(name, context);
  return signature && { signature, from: 0 };
}

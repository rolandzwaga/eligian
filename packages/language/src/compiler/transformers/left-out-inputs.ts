/**
 * Optional inputs that a call leaves out.
 *
 * An operation reads its inputs from the operation data, where the parameters of the action are
 * too, and those of the actions that called it. So `createElement("span")` would use a parameter
 * `text` as its content. Such a parameter is taken out of the way (`keepParameters` in
 * erased-parameters.ts): before the operation, or before the call of an action that has such an
 * operation.
 */
import { type AstNode, AstUtils } from 'langium';
import {
  type ActionDefinition,
  type Expression,
  isActionDefinition,
  isOperationCall,
  isPropertyChainReference,
  isStringLiteral,
  type OperationCall,
} from '../../generated/ast.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { controllerMetadata } from '../operations/host-operations.js';
import { getOperationSignature } from '../operations/index.js';
import { nullMeansOmitted } from '../operations/mapper.js';

interface Input {
  readonly name: string;
  readonly required: boolean;
}

/** The inputs in `inputs`, the parameters of `operation`, that `args` do not give */
const notGiven = (
  operation: string,
  inputs: readonly Input[],
  args: readonly Expression[]
): string[] =>
  inputs
    .filter(({ name, required }, index) => {
      const arg = args[index];
      return (
        !required && (!arg || (arg.$type === 'NullLiteral' && nullMeansOmitted(operation, name)))
      );
    })
    .map(({ name }) => name);

/** The optional inputs that the call of an operation, or of a controller, leaves out */
export function leftOutInputs(call: OperationCall, declaring: AstNode): string[] {
  const name = getOperationCallName(call);
  if (name !== 'addController') {
    return notGiven(name, getOperationSignature(name, declaring)?.parameters ?? [], call.args);
  }
  const [controller, ...args] = call.args;
  return isStringLiteral(controller)
    ? notGiven(name, controllerMetadata(controller.value, declaring)?.parameters ?? [], args)
    : [];
}

interface InputsOfAction {
  /** Left out by an operation in the action, or in one that it calls */
  readonly leftOut: ReadonlySet<string>;
  /** Read from the operation data: what the action may get from its caller */
  readonly read: ReadonlySet<string>;
}

/**
 * The names that an action must not find in the data of its caller. What it reads itself it does
 * get: an action may rely on its caller (LANGUAGE_SPEC 4.7).
 */
export function inputsLeftOutBy(
  action: ActionDefinition,
  resolve: (call: OperationCall) => ActionDefinition | undefined,
  declaring: AstNode
): string[] {
  const found = new Map<ActionDefinition, InputsOfAction>();
  const nothing: InputsOfAction = { leftOut: new Set(), read: new Set() };

  const inputsOf = (current: ActionDefinition): InputsOfAction => {
    const known = found.get(current);
    if (known) return known;
    found.set(current, nothing); // an action that calls itself
    const leftOut = new Set<string>();
    const read = new Set<string>();
    for (const node of AstUtils.streamAst(current)) {
      if (isPropertyChainReference(node) && node.scope === 'operationdata') {
        read.add(node.properties[0]);
      }
      if (!isOperationCall(node)) continue;
      const callee = calledAction(node, resolve);
      if (callee) {
        const inner = inputsOf(callee);
        for (const name of inner.leftOut) leftOut.add(name);
        for (const name of inner.read) read.add(name);
        continue;
      }
      for (const name of leftOutInputs(node, declaring)) leftOut.add(name);
      const signature = getOperationSignature(getOperationCallName(node), declaring);
      for (const { name } of signature?.dependencies ?? []) read.add(name);
    }
    for (const { name } of current.parameters) {
      leftOut.delete(name);
      read.delete(name);
    }
    const inputs = { leftOut, read };
    found.set(current, inputs);
    return inputs;
  };

  const { leftOut, read } = inputsOf(action);
  return [...leftOut].filter(name => !read.has(name));
}

const calledAction = (
  call: OperationCall,
  resolve: (call: OperationCall) => ActionDefinition | undefined
): ActionDefinition | undefined => {
  const linked = call.operationName?.ref;
  return isActionDefinition(linked) ? linked : resolve(call);
};

import { findForbiddenProperty } from 'eligius/metadata';
import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import {
  ARITHMETIC_OPERATORS,
  constantsReferencedBy,
  evaluateExpression,
  runtimeOperatorMessage,
} from '../compiler/expression-evaluator.js';
import {
  getConcatOperands,
  isConcatenation,
  isConcatRoot,
  isInConcatContext,
  RUNTIME_CONCAT_CONTEXT_MESSAGE,
  RUNTIME_CONCAT_OPERAND_MESSAGE,
} from '../compiler/runtime-concat.js';
import {
  type BinaryExpression,
  type Expression,
  isArrayLiteral,
  isBinaryExpression,
  isExpression,
  isIfStatement,
  isObjectLiteral,
  isObjectProperty,
  isOperationCall,
  isStringLiteral,
  isSystemPropertyReference,
  isUnaryExpression,
  isVariableDeclaration,
  type PropertyChainReference,
  type StringLiteral,
  type SystemPropertyReference,
  type UnaryExpression,
  type VariableDeclaration,
  type VariableReference,
} from '../generated/ast.js';
import { unknownField } from '../typing/expression-types.js';
import { forbiddenIn, isForbiddenProperty } from '../utils/forbidden-properties.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { isEngineScopeName, itemNamesAt, scopeNamesAt } from '../utils/scope-names.js';
import { getShaderImports, shaderTemplateName, TEMPLATE_PREFIX } from '../utils/shader-imports.js';
import { findSimilar } from '../utils/similar-names.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';

/** Diagnostic code for `!` applied to a runtime value outside an `if` condition. */
export const RUNTIME_NEGATION_CODE = diagnosticCode('runtime_negation_outside_condition');

/**
 * Same wording as the compiler's TransformError
 * (compiler/transformers/expression-transformer.ts, `'!'` case).
 */
export const RUNTIME_NEGATION_MESSAGE =
  'Negation of runtime values (parameters, variables, system properties) is only supported inside if/when conditions';

/**
 * Diagnostic code for an operator the compiler cannot emit because an operand is a runtime value:
 * arithmetic (`x + 10`, `-x`) anywhere, comparisons/logic (`x > 5`) outside an `if` condition.
 * The message is {@link runtimeOperatorMessage}, shared with the compiler.
 */
export const RUNTIME_OPERATOR_CODE = diagnosticCode('runtime_operator_operand');

/**
 * Diagnostic code for an all-constant expression that has no valid value (`10 % 0`, `"abc" - 1`,
 * `true + 1`, a non-finite result). The message is the constant evaluator's reason, which the
 * compiler reports too.
 */
export const INVALID_CONSTANT_CODE = diagnosticCode('invalid_constant_expression');

/**
 * Diagnostic codes for runtime string concatenation (`"#" + id`, compiler/runtime-concat.ts):
 * used outside operation/action-call arguments and action-level consts, or with an object or
 * array operand.
 */
export const RUNTIME_CONCAT_CONTEXT_CODE = diagnosticCode('runtime_concat_context');
export const RUNTIME_CONCAT_OPERAND_CODE = diagnosticCode('runtime_concat_operand');

/**
 * Diagnostic code for a reference, in the end block of an endable action or inline stagger
 * block, to a runtime (non-foldable) const of the start block.
 */
export const END_BLOCK_RUNTIME_CONST_CODE = diagnosticCode('end_block_runtime_const');

/** Diagnostic code for `@@name` where nothing sets that name. */
export const UNKNOWN_SCOPE_NAME_CODE = diagnosticCode('unknown-scope-name');

/** End-block property → start-block property of the same node (see eligian-scope-provider.ts). */
const START_LIST_OF_END_LIST: Readonly<Record<string, string>> = {
  endOperations: 'startOperations',
  endOps: 'startOps',
};

/**
 * Compile-time classification of an expression:
 * - `constant`: folds at compile time (literals, constant references, operators over those)
 * - `runtime`: definitely depends on a runtime value (parameter, system property, property chain)
 * - `unknown`: cannot tell (unresolved reference, cycle, non-const declaration target)
 */
type Constness = 'constant' | 'runtime' | 'unknown';

type OperatorExpression = BinaryExpression | UnaryExpression;

interface Problem {
  message: string;
  code: string;
  /** Node to report on, when not the operator expression itself. */
  node?: AstNode;
}

/**
 * Validates expressions for constructs the compiler cannot emit.
 */
export class ExpressionValidator extends BaseValidator {
  /**
   * Reports operator expressions the compiler rejects (expression-transformer.ts):
   * - `!` on a runtime operand outside an `if` condition (Eligius has no runtime negation outside
   *   `when` expressions)
   * - arithmetic or unary `-` on a runtime operand (Eligius has no runtime arithmetic; the
   *   compiler used to emit an inert `("$operationdata.x" + 10)` string)
   * - a comparison or logical operator on a runtime operand outside an `if` condition
   * - an all-constant operation with no valid value (`10 % 0`, `"abc" - 1`)
   *
   * Like the compiler, which transforms operands first, only the innermost offending expression
   * is reported (`!!flag` and `x + 1 + 2` yield one diagnostic each), and an operand whose
   * constness cannot be determined is not reported.
   */
  checkOperatorExpression(node: OperatorExpression, accept: ValidationAcceptor): void {
    const problem = operatorProblem(node);
    if (!problem) return;
    if (operandsOf(node).some(hasProblemWithin)) return;

    accept('error', problem.message, {
      node: problem.node ?? node,
      data: { code: problem.code },
    });
  }

  /**
   * `@@name` compiles to `$scope.name`, so a name that is no variable of a `for` around it (or
   * `@@item` in a `stagger`) and nothing the engine has reads nothing, without an error at
   * runtime. A warning: a custom operation may put more on the scope.
   */
  checkScopeName(node: SystemPropertyReference, accept: ValidationAcceptor): void {
    if (!node.name || isEngineScopeName(node.name)) return;
    if (isForbiddenProperty(node.name)) return; // `forbidden-property` has it
    const available = itemNamesAt(node);
    if (available.includes(node.name)) return;
    const hint =
      available.length > 0
        ? `Here the item is ${available.map(name => `'@@${name}'`).join(' or ')}.`
        : `The item of a loop is only there inside that loop; pass it to an action as an argument.`;
    accept(
      'warning',
      `Nothing sets '@@${node.name}' here, so it has no value at runtime. ${hint}`,
      { node, data: { code: UNKNOWN_SCOPE_NAME_CODE } }
    );
  }

  /** `$scope.curentItem`: nothing that Eligius has, but it looks like it. */
  checkScopeField(chain: PropertyChainReference, accept: ValidationAcceptor): void {
    const [name] = chain.properties;
    if (chain.scope !== 'scope' || !name || !this.services.validation.Settings.types) return;
    const known = scopeNamesAt(chain);
    if (known.includes(name)) return;
    const suggestions = findSimilar(name, known);
    if (suggestions.length === 0) return; // `setData` or host code can put more there
    const code = diagnosticCode('unknown-field');
    accept('warning', `Nothing sets '$scope.${name}'. Did you mean: ${suggestions.join(', ')}?`, {
      node: chain,
      property: 'properties',
      index: 0,
      code,
      data: { code, suggestions },
    });
  }

  /** `@@card.titel`, where the items of the list have a `title` */
  checkField(
    node: SystemPropertyReference | PropertyChainReference,
    accept: ValidationAcceptor
  ): void {
    if (!this.services.validation.Settings.types) return;
    const unknown = unknownField(node);
    if (!unknown) return;
    const { name, names } = unknown;
    const suggestions = findSimilar(name, names);
    const hint =
      suggestions.length > 0
        ? `. Did you mean: ${suggestions.join(', ')}?`
        : ` (it has: ${names.join(', ') || 'no fields'})`;
    const code = diagnosticCode('unknown-field');
    accept('warning', `There is no field '${name}' in this value${hint}`, {
      node,
      property: 'properties',
      index: node.properties.indexOf(name),
      code,
      data: { code, ...(suggestions.length > 0 && { suggestions }) },
    });
  }

  /**
   * End blocks see the consts of their start block (the compiler transforms both with one scope
   * and inlines foldable consts). A const whose value depends on a runtime value is emitted as a
   * `setVariable` in the start operations instead, and Eligius does not carry it over to the end
   * operations, so referencing it from the end block is an error.
   */
  checkEndBlockConstReference(node: VariableReference, accept: ValidationAcceptor): void {
    const declaration = node.variable?.ref;
    if (!isVariableDeclaration(declaration)) return;
    const owner = declaration.$container;
    const startProperty = declaration.$containerProperty;
    if (!owner || !Object.values(START_LIST_OF_END_LIST).includes(startProperty ?? '')) return;

    // The statement of `owner` that holds the reference must sit in the end list.
    let child: AstNode = node;
    while (child.$container && child.$container !== owner) {
      child = child.$container;
    }
    if (child.$container !== owner) return;
    const endProperty = child.$containerProperty ?? '';
    if (START_LIST_OF_END_LIST[endProperty] !== startProperty) return;

    if (classifyConstness(declaration.value) !== 'runtime') return;
    accept(
      'error',
      `'${declaration.name}' is declared in the start block from a runtime value, so it is not available in the end block: Eligius runs the end operations without the start operations' variables. Only compile-time constants of the start block can be used here.`,
      { node, data: { code: END_BLOCK_RUNTIME_CONST_CODE } }
    );
  }

  /** Eligius refuses to go through a property such as `constructor`, whatever it is a property of. */
  checkForbiddenProperty(
    node: PropertyChainReference | SystemPropertyReference | StringLiteral,
    accept: ValidationAcceptor
  ): void {
    const name = isStringLiteral(node)
      ? findForbiddenProperty(node.value)
      : forbiddenIn(
          isSystemPropertyReference(node) ? [node.name, ...node.properties] : node.properties
        );
    if (name === undefined || (isStringLiteral(node) && !isGivenToCall(node))) return;
    accept('error', forbiddenPropertyMessage(name), {
      node,
      code: diagnosticCode('forbidden-property'),
    });
  }

  /** A text `"template:<name>"`: the only templates of a program are its shader imports. */
  checkTemplateName(node: StringLiteral, accept: ValidationAcceptor): void {
    const program = this.getProgram(node);
    if (!program || !node.value.startsWith(TEMPLATE_PREFIX) || !isGivenToCall(node)) return;
    const names = getShaderImports(program).map(({ path }) => shaderTemplateName(path));
    const name = node.value.slice(TEMPLATE_PREFIX.length);
    if (names.includes(name)) return;
    const known = names.length > 0 ? ` It has: ${names.join(', ')}.` : '';
    accept(
      'error',
      `The engine reads this text as the name of a template, and the program has no template '${name}'.${known} Import a shader and use its name, or start the text in another way.`,
      { node, code: diagnosticCode('unknown-template') }
    );
  }
}

/** The `forbidden-property` message */
export const forbiddenPropertyMessage = (name: string): string =>
  `The engine refuses to read a property with the name '${name}'`;

/** Whether `text` is, as it is written, a value that a call gets, or a part of one */
function isGivenToCall(text: StringLiteral): boolean {
  let owner: AstNode | undefined = text.$container;
  while (isObjectProperty(owner) || isObjectLiteral(owner) || isArrayLiteral(owner)) {
    owner = owner.$container;
  }
  // The text of a `when` has a check of its own (`checkConditionText`)
  return isOperationCall(owner) && getOperationCallName(owner) !== 'when';
}

function operandsOf(node: OperatorExpression): Expression[] {
  return (isBinaryExpression(node) ? [node.left, node.right] : [node.operand]).filter(
    (e): e is Expression => e !== undefined
  );
}

/** True when `expr` or an operator expression nested in it has a problem of its own. */
function hasProblemWithin(expr: Expression): boolean {
  return AstUtils.streamAst(expr).some(
    n => (isBinaryExpression(n) || isUnaryExpression(n)) && operatorProblem(n) !== undefined
  );
}

/** The problem with this operator expression itself, ignoring problems in its operands. */
function operatorProblem(node: OperatorExpression): Problem | undefined {
  const operands = operandsOf(node);
  if (operands.length !== (isBinaryExpression(node) ? 2 : 1)) return undefined;

  const constness = combine(operands, new Set());
  if (constness === 'runtime' && isConcatenation(node)) {
    return concatenationProblem(node);
  }
  if (constness === 'runtime') {
    if (isUnaryExpression(node) && node.op === '!') {
      return isInsideIfCondition(node)
        ? undefined
        : { message: RUNTIME_NEGATION_MESSAGE, code: RUNTIME_NEGATION_CODE };
    }
    const unary = isUnaryExpression(node);
    // Conditions serialize comparisons and logic over runtime values, never arithmetic.
    if (unary || ARITHMETIC_OPERATORS.has(node.op) || !isInsideIfCondition(node)) {
      return { message: runtimeOperatorMessage(node.op, unary), code: RUNTIME_OPERATOR_CODE };
    }
    return undefined;
  }

  if (constness === 'constant') {
    const reason = invalidConstantReason(node, operands);
    return reason ? { message: reason, code: INVALID_CONSTANT_CODE } : undefined;
  }
  return undefined;
}

/**
 * A runtime string concatenation is lowered by the compiler (transformers/runtime-values.ts),
 * so it is valid where the compiler can place the extra operations. Like the compiler, which
 * flattens a concatenation chain into its outermost `+`, only the root of a chain is checked.
 */
function concatenationProblem(node: BinaryExpression): Problem | undefined {
  if (!isConcatRoot(node)) return undefined;
  for (const operand of getConcatOperands(node) ?? []) {
    if (isObjectOrArray(operand)) {
      return {
        message: RUNTIME_CONCAT_OPERAND_MESSAGE,
        code: RUNTIME_CONCAT_OPERAND_CODE,
        node: operand,
      };
    }
  }
  if (!isInConcatContext(node)) {
    return { message: RUNTIME_CONCAT_CONTEXT_MESSAGE, code: RUNTIME_CONCAT_CONTEXT_CODE };
  }
  return undefined;
}

/** An object/array literal, or a constant whose value is one. */
function isObjectOrArray(expr: Expression): boolean {
  if (expr.$type === 'ObjectLiteral' || expr.$type === 'ArrayLiteral') return true;
  const result = evaluateExpression(expr, constantsReferencedBy(expr));
  return result.canEvaluate && result.value !== null && typeof result.value === 'object';
}

/**
 * The constant evaluator's reason when `node` itself is an invalid constant. Operands that do not
 * evaluate (invalid themselves, or not foldable) are left to their own diagnostic / the compiler.
 */
function invalidConstantReason(
  node: OperatorExpression,
  operands: Expression[]
): string | undefined {
  const constants = constantsReferencedBy(node);
  if (!operands.every(operand => evaluateExpression(operand, constants).canEvaluate)) {
    return undefined;
  }
  const result = evaluateExpression(node, constants);
  return result.error?.invalid ? result.error.reason : undefined;
}

/**
 * Mirrors the compiler's constant evaluator (compiler/expression-evaluator.ts): a reference to
 * a `const` is constant when its initializer is. Where the compiler might still refuse to fold
 * a "constant", this reports `constant` — erring towards no diagnostic.
 */
function classifyConstness(
  expr: Expression | undefined,
  visiting: Set<VariableDeclaration> = new Set()
): Constness {
  if (!expr) return 'unknown';
  switch (expr.$type) {
    case 'StringLiteral':
    case 'NumberLiteral':
    case 'BooleanLiteral':
    case 'NullLiteral':
      return 'constant';
    case 'ParameterReference':
      // An unresolved parameter already has a linking error; do not pile on.
      return expr.parameter?.ref ? 'runtime' : 'unknown';
    case 'SystemPropertyReference':
    case 'PropertyChainReference':
      return 'runtime';
    case 'VariableReference': {
      const declaration = expr.variable?.ref;
      if (!isVariableDeclaration(declaration) || visiting.has(declaration)) return 'unknown';
      visiting.add(declaration);
      const result = classifyConstness(declaration.value, visiting);
      visiting.delete(declaration);
      return result;
    }
    case 'UnaryExpression':
      return classifyConstness(expr.operand, visiting);
    case 'BinaryExpression':
      return combine([expr.left, expr.right], visiting);
    case 'ArrayLiteral':
      return combine(expr.elements, visiting);
    case 'ObjectLiteral':
      return combine(
        expr.properties.map(p => p.value),
        visiting
      );
    default:
      return 'unknown';
  }
}

/** Any runtime part makes the whole runtime (the evaluator fails on it); otherwise unknown wins. */
function combine(exprs: Expression[], visiting: Set<VariableDeclaration>): Constness {
  let result: Constness = 'constant';
  for (const expr of exprs) {
    const part = classifyConstness(expr, visiting);
    if (part === 'runtime') return 'runtime';
    if (part === 'unknown') result = 'unknown';
  }
  return result;
}

/** True when `node` is (transitively, through expressions only) an `if` condition. */
function isInsideIfCondition(node: AstNode): boolean {
  let child: AstNode = node;
  let parent = node.$container;
  while (parent) {
    if (isIfStatement(parent)) return child.$containerProperty === 'condition';
    if (!isExpression(parent) && !isObjectProperty(parent)) return false;
    child = parent;
    parent = parent.$container;
  }
  return false;
}

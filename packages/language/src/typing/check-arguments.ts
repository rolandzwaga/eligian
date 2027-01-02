/** Whether the arguments of a call fit what they are used for (spec 070). */
import { type AstNode, AstUtils } from 'langium';
import type { OperationSignature } from '../compiler/operations/types.js';
import {
  type Expression,
  isArrayLiteral,
  isNullLiteral,
  isObjectLiteral,
  isParameterReference,
  isPropertyChainReference,
  isSystemPropertyReference,
  isVariableReference,
  type OperationCall,
  type Parameter,
} from '../generated/ast.js';
import { findSimilar } from '../utils/similar-names.js';
import { conditionsAround } from './branch-conditions.js';
import { canHold } from './conditions.js';
import { engineFails } from './engine-failures.js';
import { type EventArgument, isCommand } from './events.js';
import { declaredType, typeOf } from './expression-types.js';
import { type Misfit, misfits, type Place } from './misfits.js';
import {
  implicitArguments,
  OPERATOR,
  type ParameterUse,
  type Receiving,
  usesOfParameter,
  whenCalled,
} from './parameter-uses.js';
import { type Part, type RefusedPart, refusalOfCall, refusedParts } from './refusals.js';
import { parameterTypes } from './signature-types.js';
import { givesTo, isEndless, type TweenProblem, tweenProblems } from './tween-vars.js';
import {
  ANY,
  fits,
  fixedValues,
  jsonType,
  type NumberMeaning,
  showType,
  type Type,
} from './types.js';

export interface ArgumentProblem {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly suggestions: readonly string[];
  /** Where in the argument; undefined for the argument itself */
  readonly place?: Place;
  /** The type is right, but not the value (./refusals.ts) */
  readonly isRefused?: true;
}

/** `one of: append, prepend`, or `string | number` */
export function expected(type: Type): string {
  const values = fixedValues(type);
  return values ? `one of: ${values.join(', ')}` : showType(type);
}

/** `0 or more`, `above 0`, `between 0 and 2147483647`, with its unit when that is a time */
function limitsOf({ unit, minimum, above, maximum }: NumberMeaning): string {
  const limits =
    minimum !== undefined && maximum !== undefined
      ? `between ${minimum} and ${maximum}`
      : minimum !== undefined
        ? `of ${minimum} or more`
        : above !== undefined
          ? `above ${above}`
          : `of ${maximum} or less`;
  return `a number ${limits}${unit === 'milliseconds' || unit === 'seconds' ? ` (${unit})` : ''}`;
}

/** The closest number to `value` inside the limits; undefined when there is none: `above 0` */
const nearestIn = (value: number, { minimum, maximum }: NumberMeaning): number | undefined =>
  minimum !== undefined && value < minimum
    ? minimum
    : maximum !== undefined && value > maximum
      ? maximum
      : undefined;

/** The value, when it is known, else its type: in full when it is the kind that `type` asks for */
export function given(value: Type, type: Type): string {
  if (value.kind === 'literal') return JSON.stringify(value.value);
  const json = jsonType(value);
  return `a value of type ${json && json !== jsonType(type) ? json : showType(value)}`;
}

/** The texts of a fixed list that look like `value` */
function similarTo(value: Type, type: Type): readonly string[] {
  const texts = fixedValues(type)?.filter(each => typeof each === 'string');
  return texts && value.kind === 'literal' && typeof value.value === 'string'
    ? findSimilar(value.value, texts)
    : [];
}

const withSuggestions = (message: string, suggestions: readonly string[]) =>
  suggestions.length > 0 ? `${message}. Did you mean: ${suggestions.join(', ')}?` : message;

/** Whether the engine throws or does nothing when `value` comes to this input */
function fails(value: Type, type: Type, receiver: string, input: string): boolean {
  const json = jsonType(value);
  if (!json) return false;
  return engineFails(receiver, input, json === 'string' && fixedValues(type) ? 'unknown' : json);
}

/**
 * The value of the expression can be another one than its type says: a parameter with an annotation
 * gets what its callers give it, and not every item of a list may come to this place.
 */
const isPromised = (expression: AstNode): boolean =>
  AstUtils.streamAst(expression).some(
    node =>
      isParameterReference(node) ||
      isSystemPropertyReference(node) ||
      isPropertyChainReference(node)
  );

/** Outside its limits, where the engine throws or does nothing */
const isOutside = (misfit: Misfit): boolean =>
  misfit.kind === 'limit' && misfit.number.otherwise !== 'another value';

const isLiteral = (expression: Expression): boolean =>
  !isVariableReference(expression) &&
  !isPromised(expression) &&
  expression.$type !== 'BinaryExpression' &&
  expression.$type !== 'UnaryExpression';

/**
 * What to say about a misfit of the parameter `name` of `owner`. `reader`: the operation that asks
 * for it, when the declaration does not.
 */
function problemOf(
  misfit: Misfit,
  severity: ArgumentProblem['severity'],
  name: string,
  owner: string,
  reader?: string
): ArgumentProblem {
  const subject = `Parameter '${name}${misfit.path}' of ${owner}`;
  const problem = (message: string, suggestions: readonly string[]): ArgumentProblem => ({
    severity,
    message: withSuggestions(message, suggestions),
    suggestions,
    ...(misfit.place && { place: misfit.place }),
  });
  switch (misfit.kind) {
    case 'missing': {
      const why = reader ? `, which ${reader} reads` : '';
      return problem(
        `${subject} has no field '${misfit.name}'${misfit.similar ? ` (it has '${misfit.similar}')` : ''}${why}`,
        misfit.written === undefined ? [] : [misfit.name]
      );
    }
    case 'unknown':
      return problem(`${subject} takes no field '${misfit.name}'`, misfit.suggestions);
    case 'limit': {
      const nearest = nearestIn(misfit.value, misfit.number);
      return {
        ...problem(
          reader
            ? `${subject} gets ${misfit.value}, but ${reader} expects ${limitsOf(misfit.number)}`
            : `${subject} expects ${limitsOf(misfit.number)}; got ${misfit.value}`,
          []
        ),
        // Not in the message, which has the limits already
        suggestions: nearest === undefined ? [] : [`${nearest}`],
      };
    }
    case 'value': {
      const value = given(misfit.value, misfit.type);
      const type = expected(misfit.type);
      return problem(
        reader
          ? `${subject} gets ${value}, but ${reader} expects ${type}`
          : `${subject} expects ${type}; got ${value}`,
        similarTo(misfit.value, misfit.type)
      );
    }
  }
}

/** The error of a field that `tween` refuses; `owner`: the action that hands it over */
const refused = (name: string, { path, message, place }: TweenProblem, owner?: string) =>
  ({
    severity: 'error',
    message: owner
      ? `Parameter '${name}${path}' of ${owner} is refused by 'tween': ${message}`
      : `Parameter '${name}${path}' of 'tween' is refused: ${message}`,
    suggestions: [],
    ...(place && { place }),
  }) satisfies ArgumentProblem;

/** `Parameter 'x' of 'selectElement' is refused: it is empty` */
function refusedProblem(
  { refusal: { reason, severity, suggestions }, place }: Omit<RefusedPart, 'expression' | 'input'>,
  subject: string,
  by?: string
): ArgumentProblem {
  const says = severity === 'error' ? ` is refused${by ? ` by '${by}'` : ''}` : '';
  return {
    severity,
    message: withSuggestions(`${subject}${says}: ${reason}`, suggestions),
    suggestions,
    isRefused: true,
    ...(place && { place }),
  };
}

/** `null` where the engine needs a value */
const nothingGiven = (name: string, owner: string, reader?: string): ArgumentProblem => ({
  severity: 'error',
  message: `Parameter '${name}' of ${owner} is null, but ${reader ?? 'it'} needs a value`,
  suggestions: [],
});

const isSide = (name: string): name is 'from' | 'to' => name === 'from' || name === 'to';

/** What is wrong with the argument for the input at `index` of an operation or a controller. */
export function operationArgumentProblems(
  signature: OperationSignature,
  index: number,
  argument: Expression,
  call?: OperationCall
): readonly ArgumentProblem[] {
  const input = signature.parameters[index];
  if (!input) return [];
  const { systemName } = signature;
  if (isNullLiteral(argument) && engineFails(systemName, input.name, 'null')) {
    return [nothingGiven(input.name, `'${systemName}'`)];
  }
  const to = signature.parameters.findIndex(({ name }) => name === 'to');
  const tween =
    systemName === 'tween' && isSide(input.name)
      ? tweenProblems(
          input.name,
          argument,
          call !== undefined && givesTo(call, to),
          call !== undefined && isEndless(call)
        )
      : [];
  const found = misfits(argument, parameterTypes(signature)[index])
    // `tweenProblems` has them
    .filter(({ kind }) => kind !== 'limit' || systemName !== 'tween');
  const inType = found.map(misfit => {
    const certain =
      isOutside(misfit) ||
      (!input.fromModule &&
        misfit.kind === 'value' &&
        misfit.depth === 0 &&
        (isLiteral(argument) ||
          // Eligius' lint has an error for every value that is not in a fixed list
          (!isPromised(argument) &&
            (fixedValues(misfit.type) !== undefined ||
              fails(misfit.value, misfit.type, systemName, input.name)))));
    return problemOf(misfit, certain ? 'error' : 'warning', input.name, `'${systemName}'`);
  });
  const inValue =
    found.length > 0 || input.fromModule
      ? []
      : refusedParts(systemName, { input: input.name, path: '', expression: argument }, argument);
  return [
    ...tween.map(problem => refused(input.name, problem)),
    ...inType,
    ...inValue.map(part =>
      refusedProblem(part, `Parameter '${input.name}${part.path}' of '${systemName}'`)
    ),
  ];
}

/** What is wrong with the arguments of `call` together, each of them being right */
export function callProblem(
  { systemName, parameters }: OperationSignature,
  args: readonly Expression[],
  call: OperationCall
): ArgumentProblem | undefined {
  const given = (name: string): Type | undefined => {
    const argument = args[parameters.findIndex(each => each.name === name)];
    return argument && !isNullLiteral(argument) ? typeOf(argument) : undefined;
  };
  const refusal = refusalOfCall(systemName, given, call);
  return refusal && refusedProblem({ refusal, path: '' }, `This call of '${systemName}'`);
}

/** What is wrong with `argument`, as the argument `name` of an event of Eligius */
export const eventArgumentProblems = (
  argument: Expression,
  { name, type }: EventArgument,
  event: string
): readonly ArgumentProblem[] =>
  misfits(argument, type).map(misfit =>
    problemOf(misfit, isCommand(event) ? 'error' : 'warning', name, `event '${event}'`)
  );

/**
 * What is wrong with the value that `parameter` of `action` gets. A wrong type is an error when
 * the engine cannot do anything with it, and, for a parameter with an annotation, in a call that is
 * an event itself (`isEvent`). `place`: where to report an item of a `stagger`, which is no argument.
 */
export function actionArgumentProblems(
  action: Receiving,
  parameter: Parameter,
  argument: Expression,
  call: OperationCall,
  isEvent: boolean,
  place?: Place
): readonly ArgumentProblem[] {
  const owner = `action '${action.name}'`;
  const at = { path: '', depth: 0, ...(place && { place }) };
  const declared = declaredType(parameter);
  const undeclared = misfits(argument, declared, at);
  const promised = isPromised(argument);
  const around = conditionsAround(call);
  const item = implicitArguments(call) > 0 ? argument : undefined;
  const uses = usesOfParameter(parameter).filter(({ when }) => {
    const reached = whenCalled(when, action, call, item);
    return canHold(reached) === 'possible' && canHold(reached, around) !== 'impossible';
  });
  const ofUses = uses
    // One that contradicts the annotation is reported in the action
    .filter(use => fits(declared, use.type))
    .flatMap(use =>
      misfits(argument, use.type, at)
        .filter(({ kind }) => kind !== 'limit' || use.receiver !== 'tween' || !isSide(use.input))
        .map(misfit => ({
          misfit,
          use,
          fails:
            isOutside(misfit) ||
            (!promised &&
              misfit.kind === 'value' &&
              misfit.depth === use.depth &&
              fails(misfit.value, misfit.type, use.receiver, use.input)),
        }))
    );
  const problems = undeclared.map(misfit => {
    const isWhole = misfit.kind === 'value' && misfit.depth === 0;
    const certain = isWhole && (isEvent || ofUses.some(use => use.fails));
    return problemOf(misfit, certain ? 'error' : 'warning', parameter.name, owner);
  });
  if (undeclared.some(({ kind }) => kind !== 'unknown')) return problems;
  const needing = uses.find(
    ({ receiver, input, depth }) => depth === 0 && engineFails(receiver, input, 'null')
  );
  if (isNullLiteral(argument) && needing) {
    return [nothingGiven(parameter.name, owner, describeUse(needing))];
  }
  const refusals = new Map(
    uses
      .flatMap(use =>
        reach({ path: '', expression: argument, ...(place && { place }) }, use).flatMap(part =>
          refusedParts(use.receiver, part, call).map(
            found => [`${found.path}`, { found, by: use.receiver }] as const
          )
        )
      )
      // The first that has something against it
      .reverse()
  );

  // Of several uses that do not get what they ask for, the one that fails
  const byPath = new Map<string, (typeof ofUses)[number]>();
  for (const each of ofUses) {
    const { misfit } = each;
    const key = 'name' in misfit ? `${misfit.path}.${misfit.name}` : misfit.path;
    const before = byPath.get(key);
    if (!before || (each.fails && !before.fails)) byPath.set(key, each);
  }
  const tweens = new Map(
    uses.flatMap(({ receiver, input, depth }) =>
      receiver === 'tween' && isSide(input) && depth === 0
        ? tweenProblems(input, argument).map(problem => [problem.path, problem] as const)
        : []
    )
  );
  return [
    ...problems,
    ...[...tweens.values()].map(problem =>
      refused(parameter.name, { ...problem, place: problem.place ?? place }, owner)
    ),
    ...[...byPath.values()].map(each =>
      problemOf(
        each.misfit,
        each.fails ? 'error' : 'warning',
        parameter.name,
        owner,
        describeUse(each.use)
      )
    ),
    ...(byPath.size > 0
      ? []
      : [...refusals.values()].map(({ found, by }) =>
          refusedProblem(
            found,
            `Parameter '${parameter.name}${found.path}' of ${owner}${found.refusal.severity === 'warning' && by !== OPERATOR ? `, for '${by}'` : ''}`,
            by
          )
        )),
  ];
}

/** The parts of `value` that `use` is about: the field that an action reads of its parameter */
function reach(
  value: Omit<Part, 'input'>,
  { input, type, depth, isItem }: ParameterUse
): readonly Part[] {
  const name = isItem ? `${input}[]` : input;
  if (depth === 0) return [{ ...value, input: name }];
  const { expression, path, place } = value;
  const inside = { input: name, type: ANY, depth: depth - 1 };
  const step = (part: Expression, at: string, next: Type) =>
    reach({ path: path + at, expression: part, place: place ?? { node: part } }, {
      ...inside,
      type: next,
    } as ParameterUse);
  if (type.kind === 'list' && isArrayLiteral(expression)) {
    return expression.elements.flatMap((item, index) => step(item, `[${index}]`, type.of ?? ANY));
  }
  const [field] = type.kind === 'object' ? Object.entries(type.fields ?? {}) : [];
  const property =
    field && isObjectLiteral(expression)
      ? expression.properties.find(({ key }) => key === field[0])
      : undefined;
  return field && property ? step(property.value, `.${field[0]}`, field[1].type) : [];
}

export const describeUse = ({ receiver, input }: ParameterUse): string =>
  receiver === 'for'
    ? "the 'for' that goes through it"
    : receiver === OPERATOR
      ? input === 'divisor'
        ? 'a division in it'
        : `the operator '${input}' in it`
      : `'${input}' of '${receiver}'`;

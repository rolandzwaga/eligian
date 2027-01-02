/**
 * Values of the right type that an operation or controller refuses, or can do nothing with (spec
 * 072): `math([1], "rond")`, `selectElement("")`, an `onclick` in `setElementAttributes`. Each rule
 * is what the source of Eligius does; `refusals.spec.ts` runs the operations of the installed one.
 */
import { type AstNode, AstUtils } from 'langium';
import { hostModuleOf } from '../compiler/operations/host-operations.js';
import { OPERATION_REGISTRY } from '../compiler/operations/registry.generated.js';
import { CONTROLLERS } from '../completion/metadata/controllers.generated.js';
import {
  type Expression,
  isArrayLiteral,
  isObjectLiteral,
  isOperationCall,
  isParameterReference,
  isProgram,
  isVariableReference,
  type OperationCall,
  type VariableDeclaration,
} from '../generated/ast.js';
import { attributeProblem } from '../html/attributes.js';
import { hostMentions } from '../utils/host-texts.js';
import { mentionOf } from '../utils/mentions.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { findSimilar } from '../utils/similar-names.js';
import { typeOf } from './expression-types.js';
import { jsonProblem } from './json-type.js';
import type { Place } from './misfits.js';
import { members, type Type } from './types.js';

export interface Refusal {
  /** What comes after "is refused: ", or for a warning after the name of the parameter */
  readonly reason: string;
  readonly severity: 'error' | 'warning';
  readonly suggestions: readonly string[];
}

/** `at`: the call, for what only its program knows */
type Rule = (value: Type, at: AstNode) => Refusal | undefined;

const error = (reason: string, suggestions: readonly string[] = []): Refusal => ({
  reason,
  severity: 'error',
  suggestions,
});
const warning = (reason: string, suggestions: readonly string[] = []): Refusal => ({
  reason,
  severity: 'warning',
  suggestions,
});

/** A rule about a text that is known */
const text =
  (rule: (value: string, at: AstNode) => Refusal | undefined): Rule =>
  (type, at) =>
    type.kind === 'literal' && typeof type.value === 'string' ? rule(type.value, at) : undefined;

const EMPTY = 'it is empty';
const notEmpty = text(value => (value === '' ? error(EMPTY) : undefined));
const notBlank = text(value => (value.trim() === '' ? error(EMPTY) : undefined));

// --- Dates ------------------------------------------------------------------------

const DATE_ONLY = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/;

/** As Eligius reads it: a text without a time is midnight of that day */
function isDate(value: string): boolean {
  const [, year, month = '01', day = '01'] = DATE_ONLY.exec(value) ?? [];
  const date = year ? `${year}-${month}-${day}T00:00` : value;
  return !Number.isNaN(new Date(date).getTime());
}

const date = text(value => (isDate(value) ? undefined : error(`'${value}' is no date`)));

// --- Elements ---------------------------------------------------------------------

const ELEMENT_NAME = /^[a-z][a-z0-9-]*$/i;
const CODE_ATTRIBUTE = /^(?:on.*|srcdoc)$/i;
const SCRIPT_URL = /^(?:javascript|vbscript):/i;
const URL_ATTRIBUTES: ReadonlySet<string> = new Set([
  'action',
  'background',
  'cite',
  'data',
  'formaction',
  'href',
  'poster',
  'src',
  'xlink:href',
]);

const elementName = text(value => {
  if (!ELEMENT_NAME.test(value)) return error(`'${value}' is no name of an element`);
  return value.toLowerCase() === 'script' ? error('a script cannot be created') : undefined;
});

/** A browser passes over spaces and control characters in an address */
const withoutSpaces = (url: string): string =>
  [...url].filter(char => char.charCodeAt(0) > 0x20).join('');

function attribute(name: string, value: Type, at: AstNode): Refusal | undefined {
  const lower = name.trim().toLowerCase();
  if (CODE_ATTRIBUTE.test(lower)) {
    const event = lower.startsWith('on') ? lower.slice(2) : undefined;
    return error(
      event
        ? `an attribute cannot run code. Use: on ${event} "<selector>" run <action>()`
        : `the attribute '${lower}' can run code`
    );
  }
  if (
    URL_ATTRIBUTES.has(lower) &&
    value.kind === 'literal' &&
    SCRIPT_URL.test(withoutSpaces(String(value.value)))
  ) {
    return error('an address cannot run code. Use: on click "<selector>" run <action>()');
  }
  // jQuery takes an attribute away for `false`
  const written = value.kind === 'literal' && value.value !== false ? value.value : undefined;
  const problem = attributeProblem(lower, written === undefined ? undefined : `${written}`);
  if (!problem) return undefined;
  const { reason, ofValue, suggestions } = problem;
  if (ofValue) return warning(reason, suggestions);
  if (hostMentions(at, mentionOf(name))) return undefined;
  // In the reason: a suggestion is something to put in the place of the value
  return warning(
    suggestions.length > 0 ? `${reason}. Did you mean: ${suggestions.join(', ')}?` : reason
  );
}

// --- Calculating ------------------------------------------------------------------

const mathNames = (kind: 'function' | 'number'): readonly string[] =>
  Object.getOwnPropertyNames(Math).filter(name => typeof Math[name as 'abs'] === kind);
/** They take any number of values */
const ANY_COUNT: ReadonlySet<string> = new Set(['max', 'min', 'hypot']);

const mathFunction = text(value => {
  const functions = mathNames('function');
  if (functions.includes(value)) return undefined;
  return mathNames('number').includes(value)
    ? error(
        `'${value}' is a number, not a function: use it as a value, as in math(["${value}"], …)`
      )
    : error(`there is no function '${value}'`, findSimilar(value, functions));
});

const mathValue = text(value =>
  Number.isNaN(Number(value)) && !mathNames('number').includes(value)
    ? warning(`'${value}' is no number, so there is no result`)
    : undefined
);

// --- Animating --------------------------------------------------------------------

/** What jQuery has by itself; jQuery UI, which a host module can add, has more */
const EASINGS: readonly string[] = ['swing', 'linear'];

const easing = text((value, at) => {
  // An empty one is none at all
  if (value === '' || EASINGS.includes(value)) return undefined;
  const escaped = value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (hostMentions(at, new RegExp(`easing|jquery-?ui|${escaped}`, 'i'))) return undefined;
  return error(
    `there is no easing '${value}', only ${EASINGS.map(name => `'${name}'`).join(' and ')}. For others: tween(null, { …, ease: "power2.out" })`,
    findSimilar(value, EASINGS)
  );
});

/** What jQuery can count to: `50`, `"+=10px"`, `"50%"` */
const COUNTED = /^(?:[+-]=)?[+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?[a-z%]*$/i;
const KEYWORDS: ReadonlySet<string> = new Set(['show', 'hide', 'toggle']);

const animated = text(value =>
  COUNTED.test(value.trim()) || KEYWORDS.has(value)
    ? undefined
    : error(
        `'animate' can only count, and '${value}' is no number with a unit. Use a class with a CSS transition, or 'tween'`
      )
);

const programOf = (at: AstNode) => AstUtils.getContainerOfType(at, isProgram);

// --- Names ------------------------------------------------------------------------

/** What Eligius exports that is no operation or controller */
const PROVIDERS: readonly string[] = [
  'isSeekable',
  'BasePositionSource',
  'KeyboardStepSource',
  'RafPositionSource',
  'ScrollPositionSource',
  'VideoPositionSource',
  'DomContainerProvider',
  'SimplePlaylist',
];

const controllerNames = (at: AstNode): readonly string[] => {
  const program = programOf(at);
  const host = program && hostModuleOf(program);
  return [...CONTROLLERS.map(({ name }) => name), ...(host?.controllers ?? [])];
};

const importName = text((value, at) => {
  const program = programOf(at);
  if (!program) return undefined;
  const host = hostModuleOf(program);
  // The names of a host module that has a provider, or gives an instance, are not all declared
  if (hostMentions(at, new RegExp(`\\b${value.replace(/\W/g, '\\$&')}\\b`))) return undefined;
  const names = [
    ...Object.keys(OPERATION_REGISTRY),
    ...controllerNames(at),
    ...PROVIDERS,
    ...Object.values(host ?? {}).flatMap(each => (Array.isArray(each) ? each : [])),
  ].map(String);
  return names.includes(value)
    ? undefined
    : error(`there is nothing with the name '${value}'`, findSimilar(value, names));
});

const controllerName = text((value, at) => {
  if (!programOf(at)) return undefined;
  const names = controllerNames(at);
  return names.includes(value)
    ? undefined
    : error(`there is no controller '${value}'`, findSimilar(value, names));
});

/** A JSON value has no methods; Eligius refuses those of a list and of an element */
const instance: Rule = type => {
  const isPlain = type.kind === 'object' && type.fields && !type.open;
  return isPlain || (type.kind === 'runtime' && type.name !== 'object')
    ? error(
        isPlain
          ? 'an object that is written in the program has no methods'
          : 'the methods of an element cannot be called'
      )
    : undefined;
};

// --- The position -----------------------------------------------------------------

export const TIME_PLACEHOLDERS: readonly string[] = [
  'position',
  'duration',
  'seconds',
  'total',
  'tenths',
  'totalTenths',
];

const timeFormat = text(value => {
  const unknown = [...value.matchAll(/\{\{(.*?)\}\}/g)]
    .map(([, name]) => name.trim())
    .find(name => !TIME_PLACEHOLDERS.includes(name));
  if (unknown === undefined) {
    return value.includes('{{')
      ? undefined
      : warning(`it has no placeholder, so it is always the same text: write {{position}}`);
  }
  const names = TIME_PLACEHOLDERS.map(name => `{{${name}}}`).join(', ');
  return error(`there is no placeholder '{{${unknown}}}', only ${names}`);
});

// --- The format of a date ---------------------------------------------------------

const DATE_TOKENS = ['YYYY', 'MM', 'DD', 'HH', 'mm', 'ss'];
/** What other libraries call them */
const MEANT: Readonly<Record<string, string>> = {
  y: 'YYYY',
  Y: 'YYYY',
  M: 'MM',
  D: 'DD',
  d: 'DD',
  H: 'HH',
  h: 'HH',
  m: 'mm',
  s: 'ss',
};

/** What `formatDate` leaves as it is, or replaces inside a word */
function dateFormatProblem(format: string): Refusal | undefined {
  const words = [...format.matchAll(/[A-Za-z]+/g)].map(([word]) => word);
  for (const word of words) {
    const repeated = /^(.)\1*$/.test(word) && MEANT[word[0]];
    if (repeated && word !== repeated && (word.length > 1 || /[YMDH]/.test(word))) {
      return warning(`'formatDate' does not know '${word}', only ${DATE_TOKENS.join(', ')}`, [
        format.split(word).join(repeated),
      ]);
    }
    const inside = /mm|ss/.exec(word);
    const rest = word.replace(/YYYY|MM|DD|HH|mm|ss/g, '');
    if (inside && rest.length > 1) {
      return warning(
        `'formatDate' puts ${inside[0] === 'mm' ? 'the minutes' : 'the seconds'} in the place of '${inside[0]}' in '${word}': put the words around it with a join of texts`
      );
    }
  }
  return /mm/.test(format) && /YYYY|DD/.test(format) && !/MM|HH|ss/.test(format)
    ? warning(`'mm' is the minutes: the month is MM`, [format.replace('mm', 'MM')])
    : undefined;
}

// --- The size of an element -------------------------------------------------------

const AMOUNT = /^[-+/*](?:\d+(?:\.\d+)?|\.\d+)(?:[hw]?%?)$/;
const RATIO = /^[hw]\[ar=\d+(?:\.\d+)?-\d+(?:\.\d+)?\]$/;

function modifierProblem(value: string): Refusal | undefined {
  const [amount, ratio] = value.split('|');
  if (!/^[-+/*]/.test(amount)) return error(`'${value}' does not start with one of + - / *`);
  if (!Number.isFinite(Number.parseFloat(amount.slice(1))))
    return error(`'${amount}' has no number after the ${amount[0]}`);
  if (ratio && !RATIO.test(ratio)) return error(`'${ratio}' is no ratio: write it as h[ar=8-1]`);
  return AMOUNT.test(amount)
    ? undefined
    : warning(`'${amount}' has more in it than it reads: an amount, h or w, and %, as in +10h%`);
}

// --- Regular expressions ----------------------------------------------------------

const expressionProblem = (pattern: string): string | undefined => {
  try {
    new RegExp(pattern);
    return undefined;
  } catch (problem) {
    return problem instanceof Error ? problem.message : String(problem);
  }
};

/** `"/^a+$/g"`: a text that is written as an expression */
const SLASHES = /^\/(.+)\/[dgimsuvy]*$/;

/** It is searched as it is */
const plainText = text(value => {
  if (value === '') return error(EMPTY);
  const [, inner] = SLASHES.exec(value) ?? [];
  const isExpression =
    inner !== undefined && (/[\\^$*+?()[\]{}|]/.test(inner) || /\/[a-z]+$/.test(value));
  return isExpression
    ? warning('a text is searched as it is, and not as a regular expression')
    : undefined;
});

const fieldPattern = text(value => {
  const problem = expressionProblem(value);
  if (problem !== undefined) return error(`it is no regular expression: ${problem}`);
  return SLASHES.test(value)
    ? warning('the slashes are a part of the expression: leave them out')
    : undefined;
});

// --- Texts that are shown as they are ---------------------------------------------

/** A tag on its own can be what the text is about: "the <div> element" */
const MARKUP =
  /<br\s*\/?>|<([a-z][a-z0-9]*)(?:\s[^<>]*)?>(?=[\s\S]*<\/\1>)|&(?:nbsp|amp|lt|gt|quot|copy|[lr]dquo|[mn]dash|hellip|#\d+);/i;
const plain = (how: string) =>
  text(value => {
    const [found] = MARKUP.exec(value) ?? [];
    return found === undefined
      ? undefined
      : warning(`'${found}' is ${how} as it is written, because this takes no HTML`);
  });

const fieldRules: Rule = type => {
  if (type.kind !== 'object' || !type.fields) return undefined;
  const [minimum, maximum] = [type.fields.minLength, type.fields.maxLength].map(field =>
    field?.type.kind === 'literal' ? field.type.value : undefined
  );
  return typeof minimum === 'number' && typeof maximum === 'number' && minimum > maximum
    ? warning(`no text has ${minimum} characters or more and ${maximum} or fewer`)
    : undefined;
};

/** `*`: any field. `[]`: an item of the list */
const RULES: Readonly<Record<string, Rule>> = {
  'CssParameterController.target': notEmpty,
  'LabelController.attributeName': text((value, at) => attribute(value, { kind: 'any' }, at)),
  'PositionTextController.format': timeFormat,
  'animate.animationEasing': easing,
  'animate.animationProperties.*': animated,
  'announceToScreenReader.message': text((value, at) =>
    value.trim() === '' ? error(EMPTY) : plain('read out')({ kind: 'literal', value }, at)
  ),
  'clearStorage.key': notBlank,
  'compareDate.date1': date,
  'compareDate.date2': date,
  'createElement.elementName': elementName,
  'createElement.text': plain('shown'),
  'formatDate.date': date,
  'formatDate.format': text(dateFormatProblem),
  'getElementDimensions.modifier': text(value =>
    value === '' ? undefined : modifierProblem(value)
  ),
  'getControllerInstance.systemName': controllerName,
  'getImport.systemName': importName,
  'httpDelete.url': notBlank,
  'httpPost.url': notBlank,
  'httpPut.url': notBlank,
  'invokeObjectMethod.instance': instance,
  'loadFromStorage.key': notBlank,
  'loadJson.url': text((value, at) => {
    const problem = value.trim() === '' ? undefined : jsonProblem(value, at);
    if (problem !== undefined) return error(`the file is no valid JSON: ${problem}`);
    return value.trim() === '' ? error(EMPTY) : undefined;
  }),
  'math.args[]': mathValue,
  'math.functionName': mathFunction,
  'operator.divisor': type =>
    type.kind === 'literal' && type.value === 0
      ? warning('the action divides by it, so this cannot be 0')
      : undefined,
  'reparentElement.newParentSelector': text(value =>
    value.trim().startsWith('<')
      ? error('it is HTML, not a selector')
      : value.trim() === ''
        ? error(EMPTY)
        : undefined
  ),
  'replaceString.pattern': plainText,
  'replaceText.searchPattern': plainText,
  'saveToStorage.key': notBlank,
  'selectElement.selector': notEmpty,
  'setElementText.text': plain('shown'),
  'validateForm.validationRules.*': fieldRules,
};

/** The `pattern` of any field */
const FIELD_PATTERN = /^validateForm\.validationRules\.[^.[]+\.pattern$/;
const ATTRIBUTES = /^(?:createElement|setElementAttributes)\.attributes\.([^.[]+)$/;

/** What is wrong with `value` for `input` (`attributes.href`, `args[]`) of an operation or controller */
export function refusalOf(
  receiver: string,
  input: string,
  value: Type,
  at: AstNode
): Refusal | undefined {
  const name = `${receiver}.${input}`;
  const [, field] = ATTRIBUTES.exec(name) ?? [];
  const rule: Rule | undefined = field
    ? type => attribute(field, type, at)
    : FIELD_PATTERN.test(name)
      ? fieldPattern
      : (RULES[name] ?? RULES[name.replace(/\.[^.[]+$/, '.*')]);
  if (!rule) return undefined;
  const found = members(value).map(type => rule(type, at));
  return found.every(each => each !== undefined) ? found[0] : undefined;
}

/** A value, or a field or item in it */
export interface Part {
  /** `attributes.href`, `args[]` */
  readonly input: string;
  /** For a reader: `.href`, `[2]` */
  readonly path: string;
  readonly expression: Expression;
  /** Undefined for the value itself, and for what stands in a constant */
  readonly place?: Place;
}

/** `part`, and everything in it that is written down */
export function partsOf(
  part: Part,
  isElsewhere = false,
  constants: ReadonlySet<VariableDeclaration> = new Set()
): readonly Part[] {
  const { expression, input, path, place } = part;
  if (isVariableReference(expression)) {
    const constant = expression.variable?.ref;
    if (!constant || constants.has(constant)) return [];
    const value = { ...part, expression: constant.value };
    return partsOf(value, true, new Set([...constants, constant]));
  }
  const inner = (value: Expression, step: string, name: string) =>
    partsOf(
      {
        input: input + name,
        path: path + step,
        expression: value,
        ...(isElsewhere ? place && { place } : { place: { node: value } }),
      },
      isElsewhere,
      constants
    );
  if (isObjectLiteral(expression)) {
    const fields = expression.properties.flatMap(({ key, value }) =>
      inner(value, `.${key}`, `.${key}`)
    );
    return [part, ...fields];
  }
  if (isArrayLiteral(expression)) {
    return [
      part,
      ...expression.elements.flatMap((value, index) => inner(value, `[${index}]`, '[]')),
    ];
  }
  return [part];
}

export interface RefusedPart extends Part {
  readonly refusal: Refusal;
}

/** Every part of `value` that `receiver` refuses. What a parameter brings is checked at the calls. */
export const refusedParts = (receiver: string, value: Part, at: AstNode): readonly RefusedPart[] =>
  partsOf(value).flatMap(part => {
    if (isParameterReference(part.expression)) return [];
    const refusal = refusalOf(receiver, part.input, typeOf(part.expression), at);
    return refusal ? [{ ...part, refusal }] : [];
  });

// --- Several arguments together ---------------------------------------------------

/** `of`: the type of an argument by the name of its parameter; undefined when it is left out */
type CallRule = (
  of: (name: string) => Type | undefined,
  call: OperationCall
) => Refusal | undefined;

const isFalse = (type: Type | undefined) => type?.kind === 'literal' && type.value === false;
const isTrue = (type: Type | undefined) => type?.kind === 'literal' && type.value === true;

const CALL_RULES: Readonly<Record<string, CallRule>> = {
  math: of => {
    const [args, name] = [of('args'), of('functionName')];
    const count = args?.kind === 'list' ? args.items?.length : undefined;
    if (count === undefined || name?.kind !== 'literal') return undefined;
    const known = mathNames('function').includes(String(name.value));
    if (!known || ANY_COUNT.has(String(name.value))) return undefined;
    const needed = Math[name.value as 'abs'].length;
    if (count === needed) return undefined;
    return warning(
      `'${name.value}' calculates with ${needed === 1 ? '1 value' : `${needed} values`}, and gets ${count}${count < needed ? ', so there is no result' : ''}`
    );
  },
  MutationObserverController: of => {
    const [attributes, text] = [of('observeAttributes'), of('observeCharacterData')].map(isFalse);
    if (attributes && text && isFalse(of('observeChildList'))) {
      return error('it observes nothing: give it at least one true of the first three');
    }
    if (attributes && isTrue(of('attributeOldValue'))) {
      return error("'attributeOldValue' asks for 'observeAttributes'");
    }
    if (attributes && of('attributeFilter')?.kind === 'list') {
      return error("'attributeFilter' asks for 'observeAttributes'");
    }
    return text && isTrue(of('characterDataOldValue'))
      ? error("'characterDataOldValue' asks for 'observeCharacterData'")
      : undefined;
  },
  CssParameterController: (of, call) => {
    const target = of('target');
    if (target?.kind !== 'literal') return undefined;
    const before = AstUtils.streamContents(call.$container!)
      .filter(isOperationCall)
      .filter(
        ({ $containerProperty: list, $containerIndex: index }) =>
          list === call.$containerProperty && (index ?? 0) < (call.$containerIndex ?? 0)
      )
      .toArray();
    // Which one that removes is not followed
    if (before.some(each => getOperationCallName(each) === 'removeController')) return undefined;
    const isTaken = before.some(({ args: [name, other] }) => {
      const [of, its] = [typeOf(name), typeOf(other)];
      return of.kind === 'literal' &&
        of.value === 'CssParameterController' &&
        its.kind === 'literal'
        ? its.value === target.value
        : false;
    });
    return isTaken
      ? error(`'${target.value}' is the target of another element already`)
      : undefined;
  },
};

/** What is wrong with the arguments of `call` together */
export const refusalOfCall = (
  receiver: string,
  of: (name: string) => Type | undefined,
  call: OperationCall
): Refusal | undefined => CALL_RULES[receiver]?.(of, call);

/** Hover with the type of a parameter, a constant, a loop item and a field (spec 070, phase 8) */
import { AstUtils, GrammarUtils, type LeafCstNode } from 'langium';
import {
  type Expression,
  isActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isNumberLiteral,
  isOperationCall,
  isParameter,
  isParameterReference,
  isPropertyChainReference,
  isTimeline,
  isTimeValue,
  isVariableDeclaration,
  isVariableReference,
  type Parameter,
  type VariableDeclaration,
} from '../generated/ast.js';
import { type Chain, isChain, namesOf, shownType } from '../lsp/value-types.js';
import { type Room, roomFor } from '../typing/durations.js';
import { typeOf } from '../typing/expression-types.js';
import { parameterType } from '../typing/inferred-types.js';
import {
  askedAt,
  calledAction,
  implicitArguments,
  type ParameterUse,
  usesOfParameter,
} from '../typing/parameter-uses.js';
import { wholeOf } from '../typing/time-values.js';
import { itemType, members, type NumberMeaning, showType, type Type } from '../typing/types.js';
import { shortened } from '../utils/string-utils.js';

/** A list from a large JSON file has a type that fills the screen */
const MAX_TYPE = 600;

/** setTimeout counts in 32 bits: nobody has to know that limit to write a time */
const LONGEST = 2 ** 31 - 1;

/** `milliseconds, 0 to 1000 in this event`; undefined when the number has no meaning of its own */
function numberText({ unit, minimum, above, maximum }: NumberMeaning, room?: Room) {
  const inUnit =
    room && Math.max(0, room.unit === 'milliseconds' ? room.seconds * 1000 : room.seconds);
  const most = Math.min(
    maximum === undefined || maximum >= LONGEST ? Number.POSITIVE_INFINITY : maximum,
    inUnit === undefined ? Number.POSITIVE_INFINITY : Number(inUnit.toPrecision(12))
  );
  const isRoom = most === Number(inUnit?.toPrecision(12));
  const limits =
    most !== Number.POSITIVE_INFINITY
      ? `${minimum === undefined ? (above === undefined ? 'at most ' : `above ${above}, at most `) : `${minimum} to `}${most}`
      : minimum !== undefined
        ? `${minimum} or more`
        : above !== undefined
          ? `above ${above}`
          : undefined;
  const what = unit === 'none' || unit === 'timestamp' ? undefined : unit;
  if (!what && !limits) return undefined;
  return `${[what ?? 'number', limits].filter(Boolean).join(', ')}${isRoom ? ' in this event' : ''}`;
}

/** What the uses ask of a number, taken together; undefined for two units, or nothing */
function meaningOf(uses: readonly ParameterUse[]): NumberMeaning | undefined {
  const all = uses.flatMap(({ type }) =>
    members(type).flatMap(each => (each.kind === 'base' && each.number ? [each.number] : []))
  );
  const [first] = all;
  if (!first || all.some(({ unit }) => unit !== first.unit)) return undefined;
  const limit = (name: 'minimum' | 'above' | 'maximum', pick: (...values: number[]) => number) => {
    const values = all.flatMap(number => number[name] ?? []);
    return values.length > 0 ? { [name]: pick(...values) } : {};
  };
  return {
    unit: first.unit,
    ...limit('minimum', Math.max),
    ...limit('above', Math.max),
    ...limit('maximum', Math.min),
  };
}

/** The number or time at `node` as what gets it: `ms: milliseconds, 0 to 1000 in this event` */
function argumentMarkdown(node: Expression): string | undefined {
  const value = wholeOf(node);
  const uses = askedAt(value);
  const number = meaningOf(uses);
  const [use] = uses;
  if (!number || !use) return undefined;
  const timeline = AstUtils.getContainerOfType(value, isTimeline);
  const text = numberText(number, timeline && roomFor(timeline, value));
  if (!text) return undefined;
  const { $container: call, $containerIndex: index = 0 } = value;
  const action = isOperationCall(call) ? calledAction(call) : undefined;
  const parameter =
    isOperationCall(call) && action
      ? action.parameters[index + implicitArguments(call)]
      : undefined;
  const name = parameter?.name ?? use.input;
  const owner = action ? `\`${action.name}\`, for \`${use.input}\` of ` : '';
  return `\`\`\`eligian\n(argument) ${name}: ${text}\n\`\`\`\n\nOf ${owner}\`${use.receiver}\`.`;
}

const markdown = (kind: string, name: string, type: Type, note = ''): string =>
  `\`\`\`eligian\n(${kind}) ${name}: ${shortened(showType(type), MAX_TYPE)}\n\`\`\`${note && `\n\n${note}`}`;

function parameterMarkdown(parameter: Parameter): string | undefined {
  const owner = parameter.$container;
  // Those of a message, and of a host module, have hovers of their own
  if (!isActionDefinition(owner) && !isEventActionDefinition(owner)) return undefined;
  const { type, inferred } = parameterType(parameter);
  const isKnown = inferred && type.kind !== 'any';
  const number = meaningOf(usesOfParameter(parameter));
  const unit = number && numberText(number);
  const notes = [
    ...(unit ? [`As a number: ${unit}.`] : []),
    ...(isKnown ? [`From how \`${owner.name}\` uses it: it has no type of its own.`] : []),
  ];
  return markdown('parameter', parameter.name, type, notes.join('\n\n'));
}

const constantMarkdown = ({ name, value }: VariableDeclaration): string =>
  markdown('constant', `@${name}`, typeOf(value));

/** The names up to the one at the cursor: `$operationdata.card` of `$operationdata.card.title` */
function chainMarkdown(chain: Chain, leaf: LeafCstNode): string | undefined {
  const isOwn = !isPropertyChainReference(chain);
  const index = GrammarUtils.findNodesForProperty(chain.$cstNode, 'properties').findIndex(
    ({ offset, end }) => offset <= leaf.offset && leaf.end <= end
  );
  // On `@@item`, and on `$operationdata` itself
  const count = isOwn ? index + 2 : index + 1;
  if (count === 0) return undefined;
  const start = isOwn ? '@@' : `$${chain.scope}.`;
  const name = `${start}${namesOf(chain).slice(0, count).join('.')}`;
  return markdown(count > 1 ? 'field' : 'value', name, shownType(chain, count));
}

/** Markdown for the value at `leaf`; undefined when there is none */
export function valueMarkdown(leaf: LeafCstNode): string | undefined {
  const node = leaf.astNode;
  const isAt = (property: string) => {
    const at = GrammarUtils.findNodeForProperty(node.$cstNode, property);
    return at !== undefined && at.offset <= leaf.offset && leaf.end <= at.end;
  };
  if (isParameter(node)) return isAt('name') ? parameterMarkdown(node) : undefined;
  if (isParameterReference(node)) {
    return node.parameter?.ref && parameterMarkdown(node.parameter.ref);
  }
  if (isVariableDeclaration(node)) return isAt('name') ? constantMarkdown(node) : undefined;
  if (isVariableReference(node)) {
    const constant = node.variable?.ref;
    return isVariableDeclaration(constant) ? constantMarkdown(constant) : undefined;
  }
  if (isForStatement(node)) {
    return isAt('itemName')
      ? markdown('value', `@@${node.itemName}`, itemType(shownType(node.collection)))
      : undefined;
  }
  if (isNumberLiteral(node) || isTimeValue(node)) return argumentMarkdown(node);
  return isChain(node) ? chainMarkdown(node, leaf) : undefined;
}

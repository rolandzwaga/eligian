/** Hover with the type of a parameter, a constant, a loop item and a field (spec 070, phase 8) */
import { GrammarUtils, type LeafCstNode } from 'langium';
import {
  isActionDefinition,
  isEventActionDefinition,
  isForStatement,
  isParameter,
  isParameterReference,
  isPropertyChainReference,
  isVariableDeclaration,
  isVariableReference,
  type Parameter,
  type VariableDeclaration,
} from '../generated/ast.js';
import { type Chain, isChain, namesOf, shownType } from '../lsp/value-types.js';
import { typeOf } from '../typing/expression-types.js';
import { parameterType } from '../typing/inferred-types.js';
import { itemType, showType, type Type } from '../typing/types.js';
import { shortened } from '../utils/string-utils.js';

/** A list from a large JSON file has a type that fills the screen */
const MAX_TYPE = 600;

const markdown = (kind: string, name: string, type: Type, note = ''): string =>
  `\`\`\`eligian\n(${kind}) ${name}: ${shortened(showType(type), MAX_TYPE)}\n\`\`\`${note && `\n\n${note}`}`;

function parameterMarkdown(parameter: Parameter): string | undefined {
  const owner = parameter.$container;
  // Those of a message, and of a host module, have hovers of their own
  if (!isActionDefinition(owner) && !isEventActionDefinition(owner)) return undefined;
  const { type, inferred } = parameterType(parameter);
  const isKnown = inferred && type.kind !== 'any';
  const note = isKnown ? `From how \`${owner.name}\` uses it: it has no type of its own.` : '';
  return markdown('parameter', parameter.name, type, note);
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
  return isChain(node) ? chainMarkdown(node, leaf) : undefined;
}

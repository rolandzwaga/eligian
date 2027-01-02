/**
 * Completion from the types (spec 070, phase 8): the fields after `@@card.` and
 * `$operationdata.dimensions.`, the names after `$operationdata.`, the fields of an object that a
 * call takes, and the values of a fixed list, in a call of an action of the program too.
 */
import { type AstNode, CstUtils, GrammarUtils, type LangiumDocument } from 'langium';
import { type CompletionItem, CompletionItemKind } from 'vscode-languageserver';
import { pageElementsOf } from '../css/selector-sources.js';
import type { EligianServices } from '../eligian-module.js';
import {
  isArrayLiteral,
  isObjectLiteral,
  isObjectProperty,
  isOperationCall,
  isProgram,
  isPropertyChainReference,
  type ObjectLiteral,
  type PropertyChainReference,
} from '../generated/ast.js';
import { findActiveCall } from '../lsp/eligian-signature-help-provider.js';
import {
  globalDataAt,
  isChain,
  namesOf,
  operationDataAt,
  shownType,
  walkSteps,
} from '../lsp/value-types.js';
import { formFieldsAt } from '../typing/element-kinds.js';
import { parameterType } from '../typing/inferred-types.js';
import { argumentUses, calledAction, implicitArguments } from '../typing/parameter-uses.js';
import { receiverOf } from '../typing/signature-types.js';
import {
  ANY,
  type Field,
  fieldOf,
  fixedValues,
  itemType,
  members,
  showType,
  type Type,
} from '../typing/types.js';
import { endsInOpenString, shortened } from '../utils/string-utils.js';
import { replacingString } from './in-string.js';

const MAX_DETAIL = 80;

/** The fields of a value of `type`; those of each object that it can be */
const fieldsOf = (type: Type): readonly (readonly [string, Field])[] => [
  ...new Map(
    members(type).flatMap(each => (each.kind === 'object' ? Object.entries(each.fields ?? {}) : []))
  ),
];

const sortedAs = (index: number): string => `0_${String(index).padStart(3, '0')}`;

const fieldItem = ([name, { type, optional }]: readonly [string, Field], index: number) => ({
  label: name,
  kind: CompletionItemKind.Field,
  detail: `${shortened(showType(type), MAX_DETAIL)}${optional ? ' (optional)' : ''}`,
  sortText: sortedAs(index),
});

/** The node of the last word or sign before the cursor */
const leafBefore = (document: LangiumDocument, offset: number): AstNode | undefined => {
  const root = document.parseResult.value.$cstNode;
  return root && CstUtils.findLeafNodeBeforeOffset(root, offset - 1)?.astNode;
};

/** The names that can follow the `.` before the cursor; `null` when it is not after one */
export function memberCompletions(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionItem[] | null {
  const chain = leafBefore(document, offset);
  if (!isChain(chain) || !chain.$cstNode) return null;
  const written = document.textDocument.getText().slice(chain.$cstNode.offset, offset);
  if (!/^(@@|\$)[\w.]*$/.test(written) || !written.includes('.')) return null;
  const scope = isPropertyChainReference(chain) ? chain.scope : undefined;
  if (scope === 'scope') return null;

  const before = written.split('.').length - 1;
  const count = scope ? before - 1 : before;
  if (scope) walkSteps(services, chain);
  const start = scope === 'globaldata' ? globalDataAt : operationDataAt;
  const type =
    scope && count === 0 ? start(chain as PropertyChainReference) : shownType(chain, count);
  return fieldsOf(type)
    .filter(([name]) => /^\w+$/.test(name) && (count > 0 || name !== namesOf(chain)[0]))
    .map(fieldItem);
}

/** The fields of the form that a `validateForm` checks, as the names of its rules (spec 071) */
function formFieldItems(
  { $container: call }: ObjectLiteral,
  document: LangiumDocument,
  services: EligianServices
): CompletionItem[] {
  const root = document.parseResult.value;
  if (!isOperationCall(call) || !isProgram(root)) return [];
  if (receiverOf(call)?.signature.systemName !== 'validateForm') return [];
  const page = pageElementsOf(services, root, document.uri.toString());
  return ((page && formFieldsAt(root, page, call)) ?? []).map((label, index) => ({
    label,
    kind: CompletionItemKind.Field,
    detail: 'field of the form',
    sortText: sortedAs(index),
  }));
}

interface Place {
  /** What the call takes here */
  readonly type: Type;
  /** Where what is being written starts */
  readonly start: number;
  /** The object of which a field name is being written */
  readonly object?: ObjectLiteral;
}

/** Where in the arguments of a call the cursor is */
function placeAt(document: LangiumDocument, offset: number): Place | undefined {
  const active = findActiveCall(document, offset);
  if (!active) return undefined;
  const { call, activeParameter, argumentStart } = active;

  // From the cursor up to the call: a field name, or an item of a list (null)
  const steps: (string | null)[] = [];
  let start = argumentStart;
  let object: ObjectLiteral | undefined;
  let isInnermost = true;
  for (let node = leafBefore(document, offset); node && node !== call; node = node.$container) {
    if (isObjectProperty(node)) {
      const colon = GrammarUtils.findNodeForKeyword(node.$cstNode, ':');
      if (colon && colon.end <= offset) {
        if (isInnermost) start = colon.end;
        steps.unshift(node.key);
        isInnermost = false;
      }
    } else if (isObjectLiteral(node) || isArrayLiteral(node)) {
      const cst = node.$cstNode;
      const [opening, closing] = isObjectLiteral(node) ? ['{', '}'] : ['[', ']'];
      const open = GrammarUtils.findNodeForKeyword(cst, opening);
      const close = GrammarUtils.findNodeForKeyword(cst, closing);
      if (!open || open.end > offset || (close && close.end <= offset)) continue;
      const commas = GrammarUtils.findNodesForKeyword(cst, ',').filter(({ end }) => end <= offset);
      const from = Math.max(open.end, ...commas.map(({ end }) => end));
      if (isObjectLiteral(node)) {
        if (!isInnermost) continue;
        object = node;
      } else {
        steps.unshift(null);
      }
      if (isInnermost) start = from;
      isInnermost = false;
    }
  }

  const action = calledAction(call);
  const parameter = action?.parameters[activeParameter + implicitArguments(call)];
  const [use] = action ? [] : argumentUses(call, activeParameter);
  const whole = parameter ? parameterType(parameter).type : (use?.type ?? ANY);
  const type = steps.reduce((of: Type, step) => {
    if (step === null) return itemType(of);
    const field = fieldOf(of, step);
    return field.found ? field.type : ANY;
  }, whole);
  return { type, start, ...(object && { object }) };
}

/** The fields, or the values of a fixed list, that a call takes at the cursor; `null` elsewhere */
export function argumentCompletions(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionItem[] | null {
  const place = placeAt(document, offset);
  if (!place) return null;
  const { type, start, object } = place;
  const written = document.textDocument.getText().slice(start, offset);

  if (object) {
    if (!/^\s*[\w-]*$/.test(written)) return null;
    const present = new Set(object.properties.map(({ key }) => key));
    const items = [...fieldsOf(type).map(fieldItem), ...formFieldItems(object, document, services)]
      .filter(({ label }) => !present.has(label) || written.trim() === label)
      .map(item => ({
        ...item,
        insertText: `${/^\w+$/.test(item.label) ? item.label : JSON.stringify(item.label)}: `,
      }));
    return items.length > 0 ? items : null;
  }

  const values = fixedValues(type);
  if (!values) return null;
  const inString = endsInOpenString(written);
  const items = values
    .filter(value => !inString || typeof value === 'string')
    .map((value, index) => ({
      label: String(value),
      kind: CompletionItemKind.EnumMember,
      insertText: inString ? String(value) : JSON.stringify(value),
      sortText: sortedAs(index),
    }));
  return replacingString(document, offset, items);
}

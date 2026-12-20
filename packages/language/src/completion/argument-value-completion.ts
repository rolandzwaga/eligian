/**
 * Argument-value completion for operation calls (spec 060 phase 1, FR-002, FR-004, FR-014).
 *
 * At an operation parameter whose metadata type is a list of constants (an
 * easing, an insertion type), the values of the list replace the default
 * completion. The cursor's call, argument index and string state come from
 * {@link findActiveCall} and {@link endsInOpenString}, which also hold in an
 * unterminated call or string. Every other position returns `null`, so the
 * default completion stays (FR-003).
 *
 * At argument 0 of `setParameter` / `animateParameter` the declared parameter
 * targets are offered ahead of the default list, which stays whole (FR-014).
 */

import type { LangiumDocument } from 'langium';
import {
  type CompletionItem,
  CompletionItemKind,
  type CompletionList,
} from 'vscode-languageserver';
import { getOperationSignature, hasOperation } from '../compiler/operations/index.js';
import { type ConstantValue, isConstantValueArray } from '../compiler/operations/types.js';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { findActiveCall } from '../lsp/eligian-signature-help-provider.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { endsInOpenString } from '../utils/string-utils.js';

/**
 * Constant-list values at the cursor (FR-002, FR-004), replacing the default list;
 * `null` when the cursor is not at a constant-list parameter of an operation.
 *
 * `addController` is skipped (controller constant lists are out of scope), and so is a
 * call that resolves to an action rather than an operation.
 */
export function argumentValueCompletions(
  document: LangiumDocument,
  offset: number,
  _services: EligianServices
): CompletionList | null {
  const active = findActiveCall(document, offset);
  if (!active) return null;

  const name = getOperationCallName(active.call);
  if (name === 'addController' || !hasOperation(name, active.call)) return null;

  const param = getOperationSignature(name, active.call)?.parameters[active.activeParameter];
  if (!param || !isConstantValueArray(param.type)) return null;

  const text = document.textDocument.getText();
  const inString = endsInOpenString(text.slice(active.argumentStart, offset));
  return { items: constantListItems(param.name, param.type, inString), isIncomplete: false };
}

/** The operations whose argument 0 names a parameter target (FR-014). */
const TARGET_OPERATIONS: ReadonlySet<string> = new Set(['setParameter', 'animateParameter']);

/**
 * Declared-target items at argument 0 of `setParameter` / `animateParameter` (FR-014),
 * merged ahead of the default list (A-4); `[]` elsewhere and when no target is declared.
 */
export function parameterTargetItemsAt(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionItem[] {
  const active = findActiveCall(document, offset);
  if (active?.activeParameter !== 0) return [];

  const name = getOperationCallName(active.call);
  if (!TARGET_OPERATIONS.has(name) || !hasOperation(name, active.call)) return [];

  const scopeProvider = services.references.ScopeProvider as EligianScopeProvider;
  const { names } = scopeProvider.getDeclaredParameterTargets(active.call);
  if (names.length === 0) return [];

  const text = document.textDocument.getText();
  const inString = endsInOpenString(text.slice(active.argumentStart, offset));
  return parameterTargetItems(names, inString);
}

/**
 * One item per target name, sorted and unique; quoted unless the cursor is already in
 * a string. The `!` sort prefix orders them before Langium's own items (`0…`, `1…`).
 */
export function parameterTargetItems(
  names: readonly string[],
  inString: boolean
): CompletionItem[] {
  const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  return unique.map((name, index) => ({
    label: name,
    kind: CompletionItemKind.Value,
    detail: 'parameter target',
    insertText: inString ? name : `"${name}"`,
    sortText: `!${String(index).padStart(3, '0')}`,
  }));
}

/**
 * One item per constant, in metadata order; quoted unless the cursor is already in a
 * string, and the default value preselected.
 */
export function constantListItems(
  parameterName: string,
  constants: readonly ConstantValue[],
  inString: boolean
): CompletionItem[] {
  return constants.map((constant, index) => {
    const item: CompletionItem = {
      label: constant.value,
      kind: CompletionItemKind.EnumMember,
      detail: parameterName,
      insertText: inString ? constant.value : `"${constant.value}"`,
      sortText: `0_${String(index).padStart(3, '0')}`,
    };
    if (constant.description) item.documentation = constant.description;
    if (constant.isDefault) item.preselect = true;
    return item;
  });
}

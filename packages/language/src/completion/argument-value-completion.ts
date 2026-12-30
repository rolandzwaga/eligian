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
 * targets are offered ahead of the default list, which stays whole (FR-014); at
 * argument 0 of `runChoreography` the declared choreographies, at argument 1 of
 * `addController("CanvasController", …)` the declared renderers (phase 3, FR-008), and at argument 1 of `addController("PinnedLabelController", …)` the
 * CanvasController targets (phase 3, FR-029).
 */

import type { LangiumDocument } from 'langium';
import {
  type CompletionItem,
  CompletionItemKind,
  type CompletionList,
} from 'vscode-languageserver';
import { hostChoreographies, hostRenderers } from '../compiler/operations/host-operations.js';
import { getOperationSignature, hasOperation } from '../compiler/operations/index.js';
import { type ConstantValue, isConstantValueArray } from '../compiler/operations/types.js';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import { isStringLiteral } from '../generated/ast.js';
import { findActiveCall } from '../lsp/eligian-signature-help-provider.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { endsInOpenString } from '../utils/string-utils.js';
import { replacingString } from './in-string.js';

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
  const items = constantListItems(param.name, param.type, inString);
  return { items: replacingString(document, offset, items), isIncomplete: false };
}

/** The operations whose argument 0 names a parameter target (FR-014). */
const TARGET_OPERATIONS: ReadonlySet<string> = new Set(['setParameter', 'animateParameter']);

/**
 * Declared-target items at argument 0 of `setParameter` / `animateParameter` (FR-014),
 * and the CanvasController targets at argument 1 of
 * `addController("PinnedLabelController", …)` (phase 3 FR-029), merged ahead of the
 * default list (A-4); `[]` elsewhere and when no target is declared.
 */
export function parameterTargetItemsAt(
  document: LangiumDocument,
  offset: number,
  services: EligianServices
): CompletionItem[] {
  const active = findActiveCall(document, offset);
  if (!active) return [];

  const scopeProvider = services.references.ScopeProvider as EligianScopeProvider;
  const name = getOperationCallName(active.call);
  let names: readonly string[];
  if (active.activeParameter === 0) {
    if (!TARGET_OPERATIONS.has(name) || !hasOperation(name, active.call)) return [];
    names = scopeProvider.getDeclaredParameterTargets(active.call).names;
  } else if (active.activeParameter === 1 && name === 'addController') {
    const controller = active.call.args[0];
    if (!isStringLiteral(controller) || controller.value !== 'PinnedLabelController') return [];
    names = scopeProvider.getDeclaredProjectionTargets(active.call).names;
  } else {
    return [];
  }
  if (names.length === 0) return [];

  const text = document.textDocument.getText();
  const inString = endsInOpenString(text.slice(active.argumentStart, offset));
  return replacingString(document, offset, parameterTargetItems(names, inString));
}

/**
 * Declared-renderer items at argument 1 of `addController("CanvasController", …)`
 * (spec 060 phase 3, FR-008), merged ahead of the default list; `[]` elsewhere and when
 * the program declares no renderer.
 */
export function rendererItemsAt(document: LangiumDocument, offset: number): CompletionItem[] {
  const active = findActiveCall(document, offset);
  if (active?.activeParameter !== 1) return [];
  if (getOperationCallName(active.call) !== 'addController') return [];

  const controller = active.call.args[0];
  if (!isStringLiteral(controller) || controller.value !== 'CanvasController') return [];

  const names = hostRenderers(active.call).map(renderer => renderer.name);
  if (names.length === 0) return [];

  const text = document.textDocument.getText();
  const inString = endsInOpenString(text.slice(active.argumentStart, offset));
  return replacingString(document, offset, parameterTargetItems(names, inString, 'renderer'));
}

/** Declared-choreography items at argument 0 of `runChoreography`; `[]` elsewhere. */
export function choreographyItemsAt(document: LangiumDocument, offset: number): CompletionItem[] {
  const active = findActiveCall(document, offset);
  if (active?.activeParameter !== 0) return [];
  if (getOperationCallName(active.call) !== 'runChoreography') return [];

  const names = hostChoreographies(active.call).map(choreography => choreography.name);
  const text = document.textDocument.getText();
  const inString = endsInOpenString(text.slice(active.argumentStart, offset));
  return replacingString(document, offset, parameterTargetItems(names, inString, 'choreography'));
}

/**
 * One item per name, sorted and unique; quoted unless the cursor is already in a
 * string. The `!` sort prefix orders them before Langium's own items (`0…`, `1…`).
 */
export function parameterTargetItems(
  names: readonly string[],
  inString: boolean,
  detail = 'parameter target'
): CompletionItem[] {
  const unique = [...new Set(names)].sort((a, b) => a.localeCompare(b));
  return unique.map((name, index) => ({
    label: name,
    kind: CompletionItemKind.Value,
    detail,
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

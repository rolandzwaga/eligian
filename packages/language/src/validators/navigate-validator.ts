import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import { hasOperation } from '../compiler/operations/index.js';
import { reportNotInLayout, selectorNames } from '../css/selector-sources.js';
import { reportSelectorIssues } from '../css/selector-validation.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type InteractionStatement,
  isActionDefinition,
  isInteractionStatement,
  isProgram,
  isStringLiteral,
  isTimedEvent,
  type LibraryImport,
  type Program,
  type TimedEvent,
  type WithStatement,
} from '../generated/ast.js';
import { DOM_EVENTS, similarDomEvents } from '../utils/dom-events.js';
import { invalidKeyName } from '../utils/key-names.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getTimelines } from '../utils/program-helpers.js';
import { runtimeValueIn } from '../utils/runtime-value.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { reportOnEntries } from './operation-call/library-host-names.js';

/** Why the program has no timeline to navigate to; undefined when it has. */
function unknownTargetMessage(
  program: Program,
  target: string
): { readonly subject: string; readonly known: string } | undefined {
  const names = getTimelines(program).map(({ name }) => name);
  if (names.includes(target)) return undefined;
  const available =
    names.length > 0 ? ` Available timelines: ${names.map(name => `'${name}'`).join(', ')}.` : '';
  return {
    subject: `Unknown navigate target: '${target}'`,
    known: `. No timeline with this name exists.${available}`,
  };
}

/**
 * Validates interaction statements (`on <event> "<sel>" <verb>`: `navigate` for
 * hub ↔ chapter timeline switching, the playback verbs and `run`, idea #19).
 *
 * - The target must name a timeline declared in the same program (hard error);
 *   a click that switches to a non-existent timeline can never succeed.
 * - The selector is validated against imported CSS, like operation-call
 *   selectors (Feature 013) — every selector must resolve to imported CSS.
 * - The event should be a DOM event (warning: custom events exist).
 * - `run` starts an action, with arguments known at compile time.
 */
export class NavigateValidator extends BaseValidator {
  /**
   * The navigate target must match a timeline name in the same program.
   */
  checkNavigateTarget(node: InteractionStatement, accept: ValidationAcceptor): void {
    const program = this.getProgram(node);
    if (!program) return;
    // Partial AST (recovered after a syntax error): the parse error is enough.
    if (node.target === undefined) return;

    const message = unknownTargetMessage(program, node.target);
    if (message !== undefined) {
      accept('error', `${message.subject}${message.known}`, {
        node,
        property: 'target',
        data: { code: diagnosticCode('unknown_navigate_target') },
      });
    }
  }

  /**
   * A library has no timelines, so the targets in its actions are checked by the programs that
   * reach them: on the import entry, once per entry and name.
   */
  checkLibraryNavigateTargets(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const report = reportOnEntries(node, accept);
    for (const { libraryImport, entry, action, libraryPath } of scope.getLibraryActions(program)) {
      if (libraryImport !== node) continue;
      for (const { target } of AstUtils.streamAllContents(action).filter(isInteractionStatement)) {
        const message = target === undefined ? undefined : unknownTargetMessage(program, target);
        if (target === undefined || message === undefined) continue;
        report(
          entry,
          target,
          'error',
          `${message.subject} in action '${action.name}' (${libraryPath})${message.known}`,
          diagnosticCode('unknown_navigate_target')
        );
      }
    }
  }

  /**
   * `on key "<keys>"`: every shortcut must be one the KeyboardController can
   * match (it throws in init otherwise).
   */
  checkInteractionKeys(node: InteractionStatement, accept: ValidationAcceptor): void {
    if (node.keys === undefined) return;
    const invalid = invalidKeyName(node.keys);
    if (invalid === undefined) return;
    const message =
      invalid === ''
        ? '\'on key\' needs at least one key, such as "ArrowRight" or "shift+right, space"'
        : `Unknown key '${invalid}' in "${node.keys}". Use key names such as "ArrowRight", "space", "Enter", "Escape", "PageDown", "F1", a letter or digit, joined to modifiers (shift, alt, ctrl, meta) with '+' and separated by ','`;
    accept('error', message, { node, property: 'keys', code: diagnosticCode('unknown_key') });
  }

  /** Idea #19: the event of an interaction should be a DOM event name. */
  checkInteractionEvent(node: InteractionStatement, accept: ValidationAcceptor): void {
    if (node.event === undefined || DOM_EVENTS.has(node.event)) return;
    const similar = similarDomEvents(node.event);
    const hint =
      similar.length > 0 ? ` Did you mean: ${similar.map(e => `'${e}'`).join(', ')}?` : '';
    accept('warning', `'${node.event}' is not a known DOM event.${hint}`, {
      node,
      property: 'event',
      code: diagnosticCode('unknown_dom_event'),
      data: { suggestions: similar },
    });
  }

  /**
   * Idea #19: `run` starts an action (DOMEventListenerController runs actions,
   * not operations) and its arguments are stored in the listener, so they must
   * be known when it is attached: no parameters, loop items or property chains.
   */
  checkRunCall(node: InteractionStatement, accept: ValidationAcceptor): void {
    const call = node.call;
    if (node.verb !== 'run' || !call) return;
    if (!isActionDefinition(call.operationName?.ref)) {
      // An unknown name is reported by the operation-existence validator
      const name = getOperationCallName(call);
      if (hasOperation(name, call)) {
        accept(
          'error',
          `'run' starts an action, and '${name}' is an operation: wrap it in an action`,
          { node: call, property: 'operationName', code: diagnosticCode('run_not_an_action') }
        );
      }
      return;
    }
    for (const argument of call.args) {
      const runtime = runtimeValueIn(argument);
      if (runtime) {
        accept(
          'error',
          `A 'run' argument must be known when the listener is attached (a literal or constant): '${runtime.$cstNode?.text ?? '?'}' is a runtime value`,
          { node: runtime, code: diagnosticCode('run_runtime_argument') }
        );
      }
    }
  }

  /**
   * Idea #17: the selector of `at … target "<sel>"` and of a `with "<sel>" { }`
   * block resolve against imported CSS like every selector (a `with` selector
   * that is not a string literal is checked at runtime).
   */
  checkTargetSelector(node: TimedEvent | WithStatement, accept: ValidationAcceptor): void {
    if (!this.services) return;
    const program = this.getProgram(node);
    const documentUri = program?.$document?.uri?.toString();
    if (!program || !documentUri) return;

    let selector: string | undefined;
    let reportNode: AstNode = node;
    let property: string | undefined;
    if (isTimedEvent(node)) {
      selector = node.target;
      property = 'target';
    } else if (isStringLiteral(node.selector)) {
      selector = node.selector.value;
      reportNode = node.selector;
    }
    if (selector === undefined) return;

    this.ensureCSSImportsRegistered(program, documentUri);
    const { classes, ids } = selectorNames(this.services, program, documentUri);
    reportSelectorIssues(selector, reportNode, classes, ids, accept, property);
    reportNotInLayout(selector, reportNode, this.services, program, documentUri, accept, property);
  }

  /**
   * The navigate selector must resolve against imported CSS.
   */
  checkNavigateSelector(node: InteractionStatement, accept: ValidationAcceptor): void {
    if (!this.services) return;
    // `on key "…"` without `in "<sel>"`: attached to the timeline container
    const selector = node.selector;
    if (selector === undefined) return;

    const program = this.getProgram(node);
    const documentUri = program?.$document?.uri?.toString();
    if (!program || !documentUri) return;

    this.ensureCSSImportsRegistered(program, documentUri);

    // Idea #18: classes and ids of the imported CSS and of the layout HTML
    const { classes, ids } = selectorNames(this.services, program, documentUri);
    reportSelectorIssues(selector, node, classes, ids, accept);
    reportNotInLayout(selector, node, this.services, program, documentUri, accept, 'selector');
  }
}

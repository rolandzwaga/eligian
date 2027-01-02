import { AstUtils, type ValidationAcceptor } from 'langium';
import { hasOperation } from '../compiler/operations/index.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type InteractionStatement,
  isActionDefinition,
  isInteractionStatement,
  isProgram,
  type LibraryImport,
  type Program,
} from '../generated/ast.js';
import { positionProblem } from '../typing/places.js';
import { DOM_EVENTS, similarDomEvents } from '../utils/dom-events.js';
import { invalidKeyName } from '../utils/key-names.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getTimelines } from '../utils/program-helpers.js';
import { runtimeValueIn } from '../utils/runtime-value.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { reportOnEntries } from './operation-call/library-host-names.js';

type Verb = InteractionStatement['verb'];
/** After the same click, what comes second is all that is left. `stop` and then `play` starts again. */
const UNDONE_BY: Partial<Record<Verb, readonly Verb[]>> = {
  play: ['pause', 'stop', 'toggle'],
  pause: ['play', 'toggle'],
  toggle: ['toggle', 'play', 'pause', 'stop'],
  navigate: ['navigate'],
  seek: ['seek'],
};

const POSITION_CODE = diagnosticCode('position-out-of-range');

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

  /** The position of a `seek` or `navigate … at` lies in the timeline. */
  checkPosition(node: InteractionStatement, accept: ValidationAcceptor): void {
    const program = this.getProgram(node);
    const problem = program && positionProblem(node, program);
    if (!problem || this.isOff(problem.severity)) return;
    accept(problem.severity, problem.message, {
      node,
      property: 'position',
      code: POSITION_CODE,
    });
  }

  private isOff(severity: 'error' | 'warning'): boolean {
    return severity === 'warning' && !this.services.validation.Settings.types;
  }

  /**
   * A library has no timelines, so the targets and positions in its actions are checked by the programs that
   * reach them: on the import entry, once per entry and name.
   */
  checkLibraryNavigateTargets(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    const report = reportOnEntries(node, accept);
    for (const { libraryImport, entry, action, libraryPath } of scope.getLibraryActions(program)) {
      if (libraryImport !== node) continue;
      for (const statement of AstUtils.streamAllContents(action).filter(isInteractionStatement)) {
        const { target, position } = statement;
        const problem = positionProblem(statement, program);
        if (problem && !this.isOff(problem.severity)) {
          report(
            entry,
            `${statement.verb} ${target ?? ''} ${position?.$cstNode?.text}`,
            problem.severity,
            `${problem.message} (in action '${action.name}', ${libraryPath})`,
            POSITION_CODE
          );
        }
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

  /** Two things on one click of which the second undoes the first */
  checkInteractionsTogether(node: InteractionStatement, accept: ValidationAcceptor): void {
    const { event, keys, selector, verb } = node;
    if ((!event && !keys) || !this.services.validation.Settings.types) return;
    const { $container, $containerProperty, $containerIndex = 0 } = node;
    const beside = $containerProperty
      ? ($container as unknown as Record<string, unknown>)[$containerProperty]
      : undefined;
    const earlier = (Array.isArray(beside) ? beside : [])
      .slice(0, $containerIndex)
      .filter(isInteractionStatement)
      .find(
        other =>
          other.event === event &&
          other.keys === keys &&
          other.selector === selector &&
          UNDONE_BY[other.verb]?.includes(verb)
      );
    if (!earlier) return;
    const line = (earlier.$cstNode?.range.start.line ?? 0) + 1;
    const what = event ? `'${event}' on '${selector}'` : `The key '${keys}'`;
    const use =
      verb === earlier.verb
        ? 'Keep one of them'
        : 'For a button that does both in turn, use: toggle';
    accept(
      'warning',
      `${what} already does '${earlier.verb}' (line ${line}), and '${verb}' comes right after it. ${use}`,
      { node, property: 'verb', code: diagnosticCode('interactions-conflict') }
    );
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
}

import type { ValidationAcceptor } from 'langium';
import { hasOperation } from '../../compiler/operations/index.js';
import {
  type EndableActionDefinition,
  type EventActionDefinition,
  isDefaultImport,
  isEventActionDefinition,
  isLibraryImport,
  isNamedImport,
  type NamedImport,
  type Program,
  type RegularActionDefinition,
  type VariableDeclaration,
} from '../../generated/ast.js';
import {
  DUPLICATE_INIT_BLOCK_MESSAGE,
  getActions,
  getElements,
  getInitBlocks,
  getTimelines,
  isHtmlImport,
  isShaderImport,
  listenedEvent,
} from '../../utils/program-helpers.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';

/**
 * Program-level duplicate detection (actions, constants, timelines, event
 * actions, event handlers).
 */
export class ProgramDuplicateValidator extends BaseValidator {
  /**
   * Report every timeline after the first one that reuses a timeline name.
   *
   * Timelines are addressed by name (`navigate "t"`, the emitted Eligius
   * timeline `uri`), so a duplicate name makes navigation ambiguous.
   */
  checkDuplicateTimelines(program: Program, accept: ValidationAcceptor): void {
    // Skip partial timelines (name missing mid-edit); the syntax error covers them
    const timelines = getTimelines(program).filter(timeline => timeline.name !== undefined);

    this.reportDuplicatesByName(
      timelines,
      timeline => `Duplicate timeline name '${timeline.name}'. Timeline names must be unique.`,
      'duplicate_timeline',
      accept
    );
  }

  /** Report every `layout`, `styles`, `provider` or `locales` after the first one of its kind. */
  checkDuplicateDefaultImports(program: Program, accept: ValidationAcceptor): void {
    const seen = new Set<string>();
    for (const node of program.statements.filter(isDefaultImport)) {
      const { type } = node;
      if (seen.has(type)) {
        accept(
          'error',
          `Duplicate '${type}' import. Only one ${type} import is allowed per document.`,
          { node, property: 'type', code: diagnosticCode('import-duplicate-default') }
        );
      }
      seen.add(type);
    }
  }

  /**
   * Report every `init` block after the first one (spec 060 FR-003): a program
   * compiles to at most one `init` action, so the later blocks are errors at
   * their `init` keyword.
   */
  checkSingleInitBlock(program: Program, accept: ValidationAcceptor): void {
    for (const block of getInitBlocks(program).slice(1)) {
      accept('error', DUPLICATE_INIT_BLOCK_MESSAGE, {
        node: block,
        keyword: 'init',
        data: { code: diagnosticCode('duplicate-init-block') },
      });
    }
  }

  /**
   * Validate event action names:
   * - Error (`duplicate_event_action`) on the second and later event action
   *   with the same name.
   * - Error (`event_action_name_conflict`) when an event action shares its
   *   name with a regular/endable action or an imported action: Eligius has one
   *   list of names for both, and refuses the configuration.
   * - Warning (`event_action_name_builtin_conflict`) when an event action is
   *   named like a built-in operation. Event actions cannot be called, so this
   *   is a warning, not the error regular actions get.
   */
  checkEventActionNames(program: Program, accept: ValidationAcceptor): void {
    const eventActions = program.statements
      .filter(isEventActionDefinition)
      .filter(eventAction => eventAction.name !== undefined);
    if (eventActions.length === 0) {
      return;
    }

    this.reportDuplicatesByName(
      eventActions,
      eventAction =>
        `Duplicate event action name '${eventAction.name}'. Event action already defined.`,
      'duplicate_event_action',
      accept
    );

    const actionNames = new Set<string>(getActions(program).map(action => action.name));
    for (const libraryImport of program.statements.filter(isLibraryImport)) {
      for (const actionImport of libraryImport.actions) {
        const localName = actionImport.alias ?? actionImport.action?.$refText;
        if (localName) {
          actionNames.add(localName);
        }
      }
    }

    for (const eventAction of eventActions) {
      if (actionNames.has(eventAction.name)) {
        accept(
          'error',
          `Event action '${eventAction.name}' has the same name as an action, which the engine refuses. Rename one of them.`,
          {
            node: eventAction,
            property: 'name',
            code: diagnosticCode('event_action_name_conflict'),
          }
        );
      }
      if (hasOperation(eventAction.name)) {
        accept(
          'warning',
          `Event action '${eventAction.name}' has the same name as a built-in operation.`,
          {
            node: eventAction,
            property: 'name',
            code: diagnosticCode('event_action_name_builtin_conflict'),
          }
        );
      }
    }
  }

  /**
   * T042: US2 - Check for duplicate action definitions
   * Emit error if the same action name is defined multiple times
   */
  checkDuplicateActions(program: Program, accept: ValidationAcceptor): void {
    const actions = getElements(program).filter(
      (element): element is RegularActionDefinition | EndableActionDefinition =>
        element.$type === 'RegularActionDefinition' || element.$type === 'EndableActionDefinition'
    );

    this.reportDuplicatesByName(
      actions,
      element => `Duplicate action definition '${element.name}'. Action already defined.`,
      'duplicate_action',
      accept
    );
  }

  /**
   * Check for duplicate constant declarations
   * Emit error if constant name is declared more than once
   */
  checkDuplicateConstants(program: Program, accept: ValidationAcceptor): void {
    const constants = getElements(program).filter(
      (element): element is VariableDeclaration => element.$type === 'VariableDeclaration'
    );

    // `@name` can name an import of HTML or of a shader too. Two imports with one name are
    // reported as such (ProgramImportNameValidator)
    const imports = program.statements
      .filter(isNamedImport)
      .filter(statement => isHtmlImport(statement) || isShaderImport(statement));
    const imported = new Map(imports.map(statement => [statement.name, statement]));
    this.reportDuplicatesByName<NamedImport | VariableDeclaration>(
      [...imported.values(), ...constants],
      ({ name }) =>
        imported.has(name)
          ? `Duplicate constant declaration '${name}'. An import has this name.`
          : `Duplicate constant declaration '${name}'. Constant already defined.`,
      'duplicate_constant',
      accept
    );
  }

  /**
   * T033: Validate duplicate event/topic combinations
   *
   * Warns about duplicate event names or event+topic combinations.
   * Multiple handlers for the same event may indicate unintended behavior.
   */
  checkDuplicateEventActions(program: Program, accept: ValidationAcceptor): void {
    // Build a map of event signatures to event actions
    const eventSignatures = new Map<string, EventActionDefinition[]>();

    for (const stmt of program.statements) {
      if (stmt.$type === 'EventActionDefinition') {
        const eventAction = stmt as EventActionDefinition;

        const { name: eventName, topic: eventTopic } = listenedEvent(eventAction);
        // Skip incomplete event actions (eventName optional for completion)
        if (!eventName) {
          continue;
        }

        // Create signature: "eventName" or "eventName|topic"
        const signature = eventTopic ? `${eventName}|${eventTopic}` : eventName;

        if (!eventSignatures.has(signature)) {
          eventSignatures.set(signature, []);
        }
        eventSignatures.get(signature)!.push(eventAction);
      }
    }

    // T030: Warn about duplicates
    for (const [signature, actions] of eventSignatures) {
      if (actions.length > 1) {
        // Multiple handlers for the same event/topic combination
        const hasTopic = signature.includes('|');
        const [eventName, topic] = hasTopic ? signature.split('|') : [signature, undefined];

        for (const action of actions) {
          const message = hasTopic
            ? `Multiple handlers defined for event '${eventName}' with topic '${topic}'. This may cause unexpected behavior.`
            : `Multiple handlers defined for event '${eventName}'. This may cause unexpected behavior.`;

          accept('warning', message, {
            node: action,
            property: action.message ? 'message' : 'eventName',
            code: diagnosticCode('duplicate_event_handler'),
          });
        }
      }
    }
  }
}

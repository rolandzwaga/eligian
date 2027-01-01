/** Finds the actions of a program by their name. */

import type { ActionDefinition, Program } from '../generated/ast.js';
import { getElements } from '../utils/program-helpers.js';

/**
 * Find action by name in a program or action list
 * T018: Helper function for action lookup
 *
 * @param name Action name to find
 * @param programOrActions Either a Program AST node or an array of ActionDefinitions
 * @returns ActionDefinition if found, undefined otherwise
 */
export function findActionByName(
  name: string,
  programOrActions: Program | ActionDefinition[]
): ActionDefinition | undefined {
  // Check if we got an array of action definitions
  if (Array.isArray(programOrActions)) {
    return programOrActions.find(action => action.name === name);
  }

  // Otherwise, search in Program's elements
  const program = programOrActions;
  for (const element of getElements(program)) {
    if (
      (element.$type === 'RegularActionDefinition' ||
        element.$type === 'EndableActionDefinition') &&
      element.name === name
    ) {
      return element;
    }
  }
  return undefined;
}

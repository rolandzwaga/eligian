/** What the operations, controllers and host module of a program do with the elements of its page */

import { AstUtils } from 'langium';
import type { EligianServices } from '../eligian-module.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  isExtensionsImport,
  isOperationCall,
  isStringLiteral,
  type Program,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getTimelines } from '../utils/program-helpers.js';
import type { PageChanges } from './layout-match.js';

const ADDING: ReadonlySet<string> = new Set(['createElement', 'setElementContent']);
const REMOVING: ReadonlySet<string> = new Set([
  'removeElement',
  'clearElement',
  'setElementContent',
  'setElementText',
  'replaceText',
]);
/** Those that put elements in the page, also through the HTML of a translation */
const ADDING_CONTROLLERS: ReadonlySet<string> = new Set([
  'CanvasController',
  'LabelController',
  'LottieController',
  'NavigationController',
  'PositionTextController',
  'SubtitlesController',
]);

export function pageChanges(services: EligianServices, program: Program): PageChanges {
  const scope = services.references.ScopeProvider as EligianScopeProvider;
  const calls = [
    ...AstUtils.streamAst(program).filter(isOperationCall),
    ...scope.getLibraryCalls(program).map(({ call }) => call),
  ];
  const names = new Set(calls.map(getOperationCallName));
  const addsByController = calls.some(call => {
    const [controller] = call.args;
    return (
      getOperationCallName(call) === 'addController' &&
      !(isStringLiteral(controller) && !ADDING_CONTROLLERS.has(controller.value))
    );
  });
  const hasHost = program.statements.some(isExtensionsImport);
  const isMedia = getTimelines(program).some(
    ({ provider }) => provider === 'video' || provider === 'audio'
  );
  // `invokeObjectMethod(…, "append")`: a method of jQuery can do anything
  const isOpen = hasHost || names.has('invokeObjectMethod') || names.has('customFunction');
  const does = (operations: ReadonlySet<string>) =>
    isOpen || [...operations].some(name => names.has(name));
  return {
    adds: does(ADDING) || addsByController || isMedia,
    moves: does(new Set(['reparentElement'])),
    removes: does(REMOVING) || addsByController,
  };
}

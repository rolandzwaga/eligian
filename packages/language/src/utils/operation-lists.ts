/**
 * Where the grammar has a list of operations. Everything that walks operations or asks where one
 * stands reads this table; `operation-lists.spec.ts` compares it with the grammar, so a new block
 * cannot be forgotten.
 */
import type { AstNode } from 'langium';
import {
  EndableActionDefinition,
  EventActionDefinition,
  ForStatement,
  IfStatement,
  InitBlock,
  InlineEndableAction,
  isOperationCall,
  type OperationCall,
  type OperationStatement,
  RegularActionDefinition,
  SequenceBlock,
  SequenceItem,
  StaggerBlock,
  TimelineLifecycle,
  WithStatement,
} from '../generated/ast.js';

/**
 * What a list belongs to: `event` a timeline event, `action` an action definition, `nested` a
 * statement in another list (`if`, `for`, `with`), which does not change where the operation stands.
 */
type ListKind = 'event' | 'action' | 'handler' | 'init' | 'lifecycle' | 'nested';

export interface OperationListInfo {
  /** `$type` of the node that has the list */
  readonly owner: string;
  readonly property: string;
  readonly kind: ListKind;
  /** The list that undoes this one runs at the end; `on leave` is one too, which its `kind` says */
  readonly isEnd: boolean;
  /** The property of the same node with the other side: the end list of a start list, and back */
  readonly pair?: string;
}

const pair = (kind: ListKind, owner: string, start: string, end: string): OperationListInfo[] => [
  { owner, property: start, kind, isEnd: false, pair: end },
  { owner, property: end, kind, isEnd: true, pair: start },
];
const single = (kind: ListKind, owner: string, property: string): OperationListInfo => ({
  owner,
  property,
  kind,
  isEnd: false,
});

export const OPERATION_LISTS: readonly OperationListInfo[] = [
  ...pair(
    'event',
    InlineEndableAction.$type,
    InlineEndableAction.startOperations,
    InlineEndableAction.endOperations
  ),
  ...pair('event', SequenceBlock.$type, SequenceBlock.prelude, SequenceBlock.postlude),
  ...pair('event', SequenceItem.$type, SequenceItem.startOps, SequenceItem.endOps),
  ...pair('event', StaggerBlock.$type, StaggerBlock.startOps, StaggerBlock.endOps),
  single('action', RegularActionDefinition.$type, RegularActionDefinition.operations),
  ...pair(
    'action',
    EndableActionDefinition.$type,
    EndableActionDefinition.startOperations,
    EndableActionDefinition.endOperations
  ),
  single('handler', EventActionDefinition.$type, EventActionDefinition.operations),
  ...pair('init', InitBlock.$type, InitBlock.startOperations, InitBlock.endOperations),
  single('lifecycle', TimelineLifecycle.$type, TimelineLifecycle.operations),
  single('nested', IfStatement.$type, IfStatement.thenOps),
  single('nested', IfStatement.$type, IfStatement.elseOps),
  single('nested', ForStatement.$type, ForStatement.body),
  single('nested', WithStatement.$type, WithStatement.body),
];

const BY_PLACE: ReadonlyMap<string, OperationListInfo> = new Map(
  OPERATION_LISTS.map(info => [`${info.owner}.${info.property}`, info])
);

/** The list that `property` of `owner` is, or undefined when it holds something else. */
export const operationListInfo = (
  owner: AstNode,
  property: string
): OperationListInfo | undefined => BY_PLACE.get(`${owner.$type}.${property}`);

/** The statements in `property` of `owner`; undefined when it is no operation list. */
export function operationListOf(
  owner: AstNode,
  property: string
): readonly OperationStatement[] | undefined {
  if (!operationListInfo(owner, property)) return undefined;
  return (owner as unknown as Record<string, OperationStatement[] | undefined>)[property] ?? [];
}

/** The lists of `node`: of a statement the blocks in it, of an action or event its own blocks. */
export function operationListsOf(
  node: AstNode
): { readonly property: string; readonly statements: readonly OperationStatement[] }[] {
  return OPERATION_LISTS.filter(({ owner }) => owner === node.$type).map(({ property }) => ({
    property,
    statements: operationListOf(node, property) ?? [],
  }));
}

/**
 * The operation and action calls that `statements` make, in order, through `if`, `for` and `with`.
 * What an interaction runs later (`on click "#a" run show()`) is no call of the list.
 */
export function operationCallsIn(statements: readonly OperationStatement[]): OperationCall[] {
  return statements.flatMap(statement =>
    isOperationCall(statement)
      ? [statement]
      : operationListsOf(statement).flatMap(list => operationCallsIn(list.statements))
  );
}

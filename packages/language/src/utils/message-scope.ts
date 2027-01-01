/**
 * The messages of a program (spec 067), shared by the scope provider, the validators and the
 * compiler, as `action-scope.ts` is for actions.
 *
 * Inside a program or library a message goes by the name it is declared with, or by the alias of
 * its import. On the channel it always goes by its own name: the other side knows no alias.
 */

import { AstUtils, GrammarUtils, type URI } from 'langium';
import {
  type ActionDefinition,
  type ChannelDeclaration,
  type EventActionDefinition,
  isChannelDeclaration,
  isLibrary,
  isMessageCall,
  isMessageDeclaration,
  isProgram,
  type LibraryImport,
  type MessageCall,
  type MessageDeclaration,
  type Program,
  type TypeAnnotation,
} from '../generated/ast.js';
import { annotated, base, jsonType, showAnnotation, type Type } from '../typing/types.js';
import {
  type ActionScopeRoot,
  getActionScopeRoot,
  getLibraryImportsOf,
  type LibraryResolver,
} from './action-scope.js';

/** A message as visible from a program or library. */
export interface VisibleMessage {
  /** The name it goes by there (the import alias, when aliased). */
  readonly name: string;
  readonly message: MessageDeclaration;
}

/** The messages `root` declares itself; one whose name did not parse is left out. */
export const ownMessages = (root: ActionScopeRoot): MessageDeclaration[] =>
  (isProgram(root) ? root.statements.filter(isMessageDeclaration) : (root.messages ?? [])).filter(
    message => Boolean(message.name)
  );

/** The channel of `program`: the first one, more than one is an error. */
export const channelOf = (program: Program): ChannelDeclaration | undefined =>
  program.statements.find(isChannelDeclaration);

function importedMessagesOf(
  libraryImport: LibraryImport,
  fromUri: URI | undefined,
  resolveLibrary: LibraryResolver
): VisibleMessage[] {
  const library =
    fromUri && libraryImport.path ? resolveLibrary(fromUri, libraryImport.path) : undefined;
  return libraryImport.actions.flatMap(({ action: reference, alias }) => {
    const name = reference?.$refText;
    if (!name) return []; // a partial AST while typing
    const message = library
      ? ownMessages(library).find(own => own.name === name)
      : isMessageDeclaration(reference.ref)
        ? reference.ref
        : undefined;
    return message ? [{ name: alias ?? name, message }] : [];
  });
}

/** The messages that `root` can send and receive by name: its own, then the imported ones. */
export function getVisibleMessages(
  root: ActionScopeRoot,
  resolveLibrary: LibraryResolver
): VisibleMessage[] {
  const fromUri = AstUtils.getDocument(root).uri;
  return [
    ...ownMessages(root).map(message => ({ name: message.name, message })),
    ...getLibraryImportsOf(root).flatMap(libraryImport =>
      importedMessagesOf(libraryImport, fromUri, resolveLibrary)
    ),
  ];
}

/** The messages that the operations of `action` send, by the names of its own document. */
export const messageCallsIn = (action: ActionDefinition): MessageCall[] =>
  AstUtils.streamAllContents(action).filter(isMessageCall).toArray();

/** The message that `call` names, in the scope of the document it is written in. */
export function resolveMessage(
  call: MessageCall,
  resolveLibrary: LibraryResolver
): MessageDeclaration | undefined {
  const root = getActionScopeRoot(call);
  const name = call.message?.$refText;
  return root && name
    ? getVisibleMessages(root, resolveLibrary).find(visible => visible.name === name)?.message
    : undefined;
}

/**
 * The messages a program knows on its channel: what it declares or imports, what the library
 * actions in `actions` send, and the other messages of those libraries. A library with messages is
 * what the presentations on a channel agreed on, so one that uses only `vote` of it is not
 * surprised by a `question`.
 */
export function messagesOfProgram(
  program: Program,
  actions: readonly ActionDefinition[],
  resolveLibrary: LibraryResolver
): MessageDeclaration[] {
  const used = [
    ...getVisibleMessages(program, resolveLibrary).map(visible => visible.message),
    ...actions.flatMap(messageCallsIn).flatMap(call => resolveMessage(call, resolveLibrary) ?? []),
  ];
  const libraries = new Set(used.map(message => message.$container).filter(isLibrary));
  return [...new Set([...used, ...[...libraries].flatMap(ownMessages)])];
}

/**
 * What a handler can read, in order: the arguments of the message, and then who sent it. The
 * sender is an anonymous text of Eligius, which tells one presentation from another.
 */
export const handlerArguments = (
  message: MessageDeclaration
): readonly { readonly name: string; readonly type: Type }[] => [
  ...message.parameters.map(({ name, type }) => ({ name, type: annotated(type) })),
  { name: 'the sender', type: base('string') },
];

/** What the engine calls the type of an argument. Another one is an error (`checkMessage`). */
export function messageArgumentType(
  annotation: TypeAnnotation | undefined
): 'string' | 'number' | 'boolean' | undefined {
  const type = jsonType(annotated(annotation));
  return type === 'object' || type === 'array' ? undefined : type;
}

/** Whether `node` is an `on message …`, also while its message is not there yet. */
export const isMessageHandler = (node: EventActionDefinition): boolean =>
  node.message !== undefined ||
  GrammarUtils.findNodeForKeyword(node.$cstNode, 'message') !== undefined;

/** `vote(answer: string)`, as in its declaration. */
export const messageSignature = (message: MessageDeclaration, name = message.name): string =>
  `${name}(${message.parameters.map(({ name, type }) => `${name}: ${showAnnotation(type)}`).join(', ')})`;

import { type AstNode, AstUtils, type ValidationAcceptor } from 'langium';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type ArrayLiteral,
  type EventActionDefinition,
  type InteractionStatement,
  isArrayLiteral,
  isChannelDeclaration,
  isEventActionDefinition,
  isLibraryImport,
  isMessageCall,
  isMessageDeclaration,
  isNullLiteral,
  type Library,
  type LibraryImport,
  type MessageCall,
  type MessageDeclaration,
  type OperationCall,
  type Program,
  type SendStatement,
} from '../generated/ast.js';
import { expected, given } from '../typing/check-arguments.js';
import { typeOf } from '../typing/expression-types.js';
import { ANY, annotated, fits, jsonType, showAnnotation } from '../typing/types.js';
import { getActionScopeRoot } from '../utils/action-scope.js';
import { formatValidationMessage } from '../utils/error-builder.js';
import {
  channelOf,
  getVisibleMessages,
  handlerArguments,
  isMessageHandler,
  messageArgumentType,
  messageCallsIn,
  messageSignature,
  messagesOfProgram,
  ownMessages,
  resolveMessage,
} from '../utils/message-scope.js';
import { messageTextAsHtml } from '../utils/message-text.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getActions } from '../utils/program-helpers.js';
import { runtimeValueIn } from '../utils/runtime-value.js';
import { findSimilar } from '../utils/similar-names.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { constantString } from './route-references.js';

const NO_CHANNEL =
  'This program has no channel, so the message reaches nobody. Add one, the same in every presentation that belongs together: channel "<name>"';

const unknownMessage = (name: string, known: readonly MessageDeclaration[]): string => {
  if (known.length === 0) {
    return `There is no message '${name}': the program declares none. Declare it: message ${name}()`;
  }
  const similar = findSimilar(
    name,
    known.map(message => message.name)
  );
  const hint = similar.length > 0 ? `. Did you mean: ${similar.join(', ')}?` : '';
  return `There is no message '${name}'${hint}`;
};

/** Validations of messages between presentations (spec 067). */
export class MessageValidator extends BaseValidator {
  private get scope(): EligianScopeProvider {
    return this.services.references.ScopeProvider as EligianScopeProvider;
  }

  /** One channel per program, with a name. */
  checkChannel(program: Program, accept: ValidationAcceptor): void {
    const channels = program.statements.filter(isChannelDeclaration);
    for (const channel of channels) {
      if (channel.name !== undefined && channel.name.trim() === '') {
        accept('error', 'A channel needs a name, such as "quiz-night"', {
          node: channel,
          property: 'name',
          code: diagnosticCode('channel-name-empty'),
        });
      }
    }
    for (const channel of channels.slice(1)) {
      accept('error', 'A program has one channel: remove the others', {
        node: channel,
        code: diagnosticCode('channel-duplicate'),
      });
    }
  }

  /** A message and an action cannot share a name: an import could not tell them apart. */
  checkMessageNames(root: Program | Library, accept: ValidationAcceptor): void {
    const actions = new Set(
      (root.$type === 'Library' ? root.actions : getActions(root)).map(action => action.name)
    );
    const messages = ownMessages(root);
    this.reportDuplicatesByName(
      messages,
      ({ name }) => `Duplicate message '${name}'. Message already declared.`,
      diagnosticCode('message-duplicate'),
      accept
    );
    for (const message of messages) {
      if (!actions.has(message.name)) continue;
      accept('error', `'${message.name}' is already the name of an action. Rename one of them.`, {
        node: message,
        property: 'name',
        code: diagnosticCode('message-duplicate'),
      });
    }
  }

  checkMessageParameters(message: MessageDeclaration, accept: ValidationAcceptor): void {
    this.reportDuplicatesByName(
      message.parameters.filter(({ name }) => name !== undefined),
      ({ name }) => `Duplicate parameter name '${name}'`,
      diagnosticCode('duplicate_parameter'),
      accept
    );
    for (const { name, type } of message.parameters) {
      if (!type || messageArgumentType(type)) continue;
      accept(
        'error',
        `Parameter '${name}' of message '${message.name}' has type ${showAnnotation(type)}: a message carries strings, numbers and booleans, one kind per parameter`,
        { node: type, code: diagnosticCode('message-argument-type') }
      );
    }
  }

  /** A message that the program declares, and neither sends nor receives. */
  checkUnusedMessages(program: Program, accept: ValidationAcceptor): void {
    const own = program.statements.filter(isMessageDeclaration).filter(({ name }) => name);
    if (own.length === 0) return;
    const used = new Set(
      AstUtils.streamAllContents(program)
        .toArray()
        .flatMap(node =>
          isMessageCall(node) || isEventActionDefinition(node) ? (node.message?.$refText ?? []) : []
        )
    );
    for (const message of own) {
      if (used.has(message.name)) continue;
      accept(
        'warning',
        `Message '${message.name}' is never used: nothing sends it, and no 'on message ${message.name}' receives it`,
        { node: message, property: 'name', code: diagnosticCode('message-unused') }
      );
    }
  }

  /** The arguments of a `send` fit the declaration: the engine refuses others. */
  checkMessageCall(call: MessageCall, accept: ValidationAcceptor): void {
    const message = call.message?.ref;
    if (!message) return; // unresolved-reference, or a syntax error
    this.reportArguments(message, call.message.$refText, call, accept);
  }

  /** The same for the operation `sendMessage("<name>", [ … ])`, which `send` compiles to. */
  checkSendMessage(call: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(call) !== 'sendMessage') return;
    const [messageName, messageArgs] = call.args;
    const name = constantString(messageName);
    const known = this.messagesAround(call);
    if (name === undefined || !known) return;
    const message = known.find(each => each.name === name);
    if (message) {
      if (isArrayLiteral(messageArgs)) {
        this.reportArguments(message, name, messageArgs, accept);
      }
      return;
    }
    // The program that imports a library can know more messages
    if (!this.getProgram(call)) return;
    accept('error', unknownMessage(name, known), {
      node: messageName,
      code: diagnosticCode('unknown-message'),
    });
  }

  /** `on event "message"` runs for the message that its topic names. */
  checkMessageTopic(node: EventActionDefinition, accept: ValidationAcceptor): void {
    if (node.eventName !== 'message' || !this.getProgram(node)) return;
    const known = this.messagesAround(node) ?? [];
    const { eventTopic: topic } = node;
    // Without messages it can be an event of the page that embeds the presentation
    if (known.length === 0 || known.some(({ name }) => name === topic)) return;
    accept(
      'warning',
      formatValidationMessage(
        topic === undefined
          ? 'No message starts this: a message comes with its name as the topic'
          : `No message starts this. ${unknownMessage(topic, known)}`,
        'Write `on message <name> action …`'
      ),
      {
        node,
        property: topic === undefined ? 'eventName' : 'eventTopic',
        code: diagnosticCode('unknown-message'),
      }
    );
  }

  /** The messages by the names they have on the channel; undefined when nothing knows them */
  private messagesAround(node: AstNode): readonly MessageDeclaration[] | undefined {
    const { resolveLibrary } = this.scope;
    const program = this.getProgram(node);
    if (program) {
      const actions = this.scope.getLibraryActions(program).map(({ action }) => action);
      return messagesOfProgram(program, actions, resolveLibrary);
    }
    const root = getActionScopeRoot(node);
    return root && getVisibleMessages(root, resolveLibrary).map(({ message }) => message);
  }

  private reportArguments(
    message: MessageDeclaration,
    name: string,
    call: MessageCall | ArrayLiteral,
    accept: ValidationAcceptor
  ): void {
    const args = isArrayLiteral(call) ? call.elements : call.args;
    const { parameters } = message;
    if (args.length !== parameters.length) {
      const count = parameters.length;
      accept(
        'error',
        `Message ${messageSignature(message, name)} takes ${count} argument${count === 1 ? '' : 's'}, but got ${args.length}`,
        { node: call, code: diagnosticCode('message-argument-count') }
      );
      return;
    }
    for (const [index, parameter] of parameters.entries()) {
      const argument = args[index];
      const value = typeOf(argument);
      const type = annotated(parameter.type);
      if (!isNullLiteral(argument) && fits(value, type)) continue;
      const actual = isNullLiteral(argument) ? 'null' : given(value, type);
      // The engine only knows that it is a string: the receiver does not expect this one
      const isSent = jsonType(value) === jsonType(type) && jsonType(type) !== undefined;
      if (isSent && !this.services.validation.Settings.types) continue;
      accept(
        isSent ? 'warning' : 'error',
        `Parameter '${parameter.name}' of message '${name}' expects ${expected(type)}; got ${actual}`,
        { node: argument, code: diagnosticCode('message-argument-type') }
      );
    }
  }

  /** `on click "#a" send vote("a")`: the listener stores the arguments, as those of `run`. */
  checkSendInteraction(node: InteractionStatement, accept: ValidationAcceptor): void {
    for (const argument of node.message?.args ?? []) {
      const runtime = runtimeValueIn(argument);
      if (!runtime) continue;
      accept(
        'error',
        `The argument of this 'send' must be known when the listener is attached (a literal or constant): '${runtime.$cstNode?.text ?? '?'}' is a runtime value. Send it from an action`,
        { node: runtime, code: diagnosticCode('send-runtime-argument') }
      );
    }
  }

  /** `send` and `on message` need a channel. A library has none: its programs are checked. */
  checkHasChannel(
    node: SendStatement | InteractionStatement | EventActionDefinition,
    accept: ValidationAcceptor
  ): void {
    const uses =
      node.$type === 'SendStatement' ||
      (node.$type === 'InteractionStatement' ? node.verb === 'send' : isMessageHandler(node));
    const program = uses ? this.getProgram(node) : undefined;
    if (!program || channelOf(program)) return;
    accept('error', NO_CHANNEL, { node, code: diagnosticCode('message-without-channel') });
  }

  /** What a handler can read: the arguments of its message, and who sent it. */
  checkMessageHandler(node: EventActionDefinition, accept: ValidationAcceptor): void {
    const message = node.message?.ref;
    if (!message) return;
    const signature = messageSignature(message, node.message?.$refText);
    const { length: count } = message.parameters;
    const given = handlerArguments(message);
    if (node.parameters.length > given.length) {
      accept(
        'warning',
        `Message ${signature} has ${count} argument${count === 1 ? '' : 's'}, and after ${count === 1 ? 'it' : 'them'} comes the sender: '${node.parameters[given.length].name}' will be undefined`,
        {
          node: node.parameters[given.length],
          property: 'name',
          code: diagnosticCode('event_argument_count_mismatch'),
        }
      );
    }
    for (const [index, { name, type }] of given.entries()) {
      const parameter = node.parameters[index];
      if (!parameter?.type || fits(type, annotated(parameter.type))) continue;
      accept(
        'error',
        `Type mismatch for parameter '${parameter.name}': declared as '${showAnnotation(parameter.type)}', but ${index < count ? `'${name}'` : name} of message ${signature} is ${expected(type)}`,
        { node: parameter, property: 'type', code: diagnosticCode('event_type_mismatch') }
      );
    }
  }

  /** D5: the text of a message is not HTML. */
  checkMessageAsHtml(node: EventActionDefinition, accept: ValidationAcceptor): void {
    const message = node.message?.ref;
    // `on event "message"` says nothing about the types
    if (!message && node.eventName !== 'message') return;
    const texts = node.parameters
      .filter(
        (_, index) =>
          !message || jsonType(handlerArguments(message)[index]?.type ?? ANY) === 'string'
      )
      .map(({ name }) => name);
    const findAction = (name: string, call: Parameters<typeof AstUtils.getDocument>[0]) =>
      this.scope.findCallableAction(name, call);
    for (const { argument, through } of messageTextAsHtml(node, texts, findAction)) {
      const path =
        through.length > 0 ? `, through ${through.map(n => `'${n}'`).join(' and ')}` : '';
      accept(
        'error',
        formatValidationMessage(
          `The text of a message ends up as HTML in setElementContent${path}. Whoever sends it can run a script in this page`,
          through.length > 0
            ? 'Use an action that writes it as plain text, with setElementText'
            : 'Write it as plain text: setElementText'
        ),
        { node: argument, code: diagnosticCode('message-as-html') }
      );
    }
  }

  /** What library actions send, against the program that imports them. */
  checkLibraryMessages(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (program.$type !== 'Program') return;
    const { resolveLibrary } = this.scope;

    if (!channelOf(program)) {
      const reported = new Set<unknown>();
      for (const { libraryImport, entry, action, libraryPath } of this.scope.getLibraryActions(
        program
      )) {
        const [call] = libraryImport === node ? messageCallsIn(action) : [];
        if (!call || reported.has(entry)) continue;
        reported.add(entry);
        accept(
          'error',
          `Action '${action.name}' (${libraryPath}) sends '${call.message?.$refText}'. ${NO_CHANNEL}`,
          { node: entry, code: diagnosticCode('message-without-channel') }
        );
      }
    }

    // On the channel a message goes by its own name, whatever the alias
    const first = new Map(ownMessages(program).map(message => [message.name, message]));
    for (const libraryImport of program.statements.filter(isLibraryImport)) {
      for (const entry of libraryImport.actions) {
        const member = entry.action?.ref;
        const messages = isMessageDeclaration(member)
          ? [member]
          : this.scope
              .getLibraryActions(program)
              .filter(reached => reached.entry === entry)
              .flatMap(({ action }) => messageCallsIn(action))
              .flatMap(call => resolveMessage(call, resolveLibrary) ?? []);
        for (const message of new Set(messages)) {
          const other = first.get(message.name);
          if (!other) first.set(message.name, message);
          if (!other || other === message || libraryImport !== node) continue;
          accept(
            'error',
            `Two different messages are named '${message.name}': on the channel they cannot be told apart. Rename one of them.`,
            { node: entry, code: diagnosticCode('message-name-conflict') }
          );
        }
      }
    }
  }
}

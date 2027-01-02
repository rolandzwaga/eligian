import { type AstNode, AstUtils, type DiagnosticInfo, type ValidationAcceptor } from 'langium';
import { TIMELINE_EVENTS } from '../completion/metadata/timeline-events.generated.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type ActionImport,
  type EventActionDefinition,
  type Expression,
  isArrayLiteral,
  isEventActionDefinition,
  isOperationCall,
  type OperationCall,
  type Program,
} from '../generated/ast.js';
import { extractLanguageCodes } from '../labels/index.js';
import {
  type ArgumentProblem,
  actionArgumentProblems,
  eventArgumentProblems,
} from '../typing/check-arguments.js';
import { eventArguments, isCommand } from '../typing/events.js';
import { itemsOf } from '../typing/expression-types.js';
import { argumentTextKind } from '../typing/parameter-uses.js';
import { hostMentions } from '../utils/host-texts.js';
import { mentionOf } from '../utils/mentions.js';
import { isMessageHandler } from '../utils/message-scope.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { getTimelines } from '../utils/program-helpers.js';
import { findSimilar } from '../utils/similar-names.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { constantString } from './route-references.js';

interface Broadcast {
  readonly call: OperationCall;
  /** Undefined when they are only known while it plays; no topic is `''` */
  readonly name: string | undefined;
  readonly topic: string | undefined;
  /** The entry of the library action that it stands in */
  readonly entry?: ActionImport;
}

interface Finding {
  readonly severity: 'error' | 'warning';
  readonly message: string;
  readonly code: string;
  readonly suggestions?: readonly string[];
  readonly place: DiagnosticInfo<AstNode>;
}

const BUILT_IN = new Set(TIMELINE_EVENTS.map(({ name }) => name));

/** The engine broadcasts it with the name of a message as its topic: `message-validator.ts` */
const MESSAGE = 'message';

const withTopic = (topic: string) => (topic ? `with topic '${topic}'` : 'without a topic');

const hintOf = (suggestions: readonly string[]) =>
  suggestions.length > 0 ? `. Did you mean: ${suggestions.join(', ')}?` : '';

/** The two sides of an event: what broadcasts it, and the `on event` that listens (spec 072) */
export class BroadcastValidator extends BaseValidator {
  private get scope(): EligianScopeProvider {
    return this.services.references.ScopeProvider as EligianScopeProvider;
  }

  checkEvents(program: Program, accept: ValidationAcceptor): void {
    const handlers = program.statements
      .filter(isEventActionDefinition)
      .filter(handler => handler.eventName && !isMessageHandler(handler));
    const broadcasts = this.broadcastsOf(program);
    const reported = new Set<string>();
    const report = (entry: ActionImport | undefined, finding: Finding): void => {
      const { severity, message, code, suggestions = [], place } = finding;
      if (severity === 'warning' && !this.services.validation.Settings.types) return;
      const data = suggestions.length > 0 ? { data: { code, suggestions } } : {};
      if (!entry) {
        accept(severity, message, { ...place, code, ...data });
        return;
      }
      const inLibrary = `${message} (in an action of the library)`;
      const key = `${entry.$containerIndex} ${inLibrary}`;
      if (reported.has(key)) return;
      reported.add(key);
      accept(severity, inLibrary, { node: entry, code });
    };

    for (const { call, name, topic, entry } of broadcasts) {
      if (name === undefined || topic === undefined || name === MESSAGE) continue;
      const own = handlers.filter(handler => handler.eventName === name);
      const heard = own.filter(handler => (handler.eventTopic ?? '') === topic);
      const isOfEngine = BUILT_IN.has(name) && topic === '';
      if (heard.length === 0 && !isOfEngine) {
        const finding = this.notHeard(program, call, name, topic, own);
        if (finding) report(entry, finding);
      }
      for (const finding of argumentsOf(call, name, isOfEngine, heard)) report(entry, finding);
    }
    for (const handler of handlers) {
      const finding = this.notSent(program, handler, broadcasts);
      if (finding) report(undefined, finding);
    }
    this.checkNames(program, handlers, report);
  }

  private broadcastsOf(program: Program): readonly Broadcast[] {
    const read = (call: OperationCall, entry?: ActionImport): Broadcast[] => {
      if (getOperationCallName(call) !== 'broadcastEvent' || call.args.length < 2) return [];
      const [, name, topic] = call.args;
      return [
        {
          call,
          name: constantString(name),
          topic: topic ? constantString(topic) : '',
          ...(entry && { entry }),
        },
      ];
    };
    return [
      ...AstUtils.streamAst(program)
        .filter(isOperationCall)
        .flatMap(call => read(call)),
      ...this.libraryCalls(program).flatMap(({ call, entry }) => read(call, entry)),
    ];
  }

  private libraryCalls(program: Program) {
    return this.scope
      .getLibraryActions(program)
      .flatMap(({ action, entry }) =>
        [...AstUtils.streamAst(action).filter(isOperationCall)].map(call => ({ call, entry }))
      );
  }

  /** A broadcast that nobody listens to. The engine and its controllers listen without a topic. */
  private notHeard(
    program: Program,
    call: OperationCall,
    name: string,
    topic: string,
    own: readonly EventActionDefinition[]
  ): Finding | undefined {
    if (hostMentions(program, mentionOf(name))) return undefined;
    const code = diagnosticCode('event-not-heard');
    const [, nameAt, topicAt] = call.args;
    if (own.length > 0) {
      const topics = own.map(({ eventTopic }) => eventTopic ?? '');
      return {
        severity: 'warning',
        message: `Nothing listens to event '${name}' ${withTopic(topic)}: 'on event' has it ${topics.map(withTopic).join(' and ')}`,
        code,
        place: { node: topicAt ?? nameAt },
      };
    }
    if (BUILT_IN.has(name)) {
      return {
        severity: 'warning',
        message: `Nothing listens to event '${name}' ${withTopic(topic)}: the engine has it without a topic`,
        code,
        place: { node: topicAt ?? nameAt },
      };
    }
    const handled = program.statements
      .filter(isEventActionDefinition)
      .flatMap(({ eventName }) => (eventName ? [eventName] : []));
    const suggestions = findSimilar(name, new Set([...handled, ...BUILT_IN]));
    return {
      severity: 'warning',
      message: `Nothing listens to event '${name}': no 'on event' has it, and it is no event of Eligius${hintOf(suggestions)}`,
      code,
      suggestions,
      place: { node: nameAt },
    };
  }

  /** An `on event` whose topic no broadcast has; the name itself is `unknown_event_name`. */
  private notSent(
    program: Program,
    handler: EventActionDefinition,
    broadcasts: readonly Broadcast[]
  ): Finding | undefined {
    const { eventName: name = '', eventTopic: topic = '' } = handler;
    if (name === MESSAGE || (BUILT_IN.has(name) && topic === '')) return undefined;
    const same = broadcasts.filter(each => each.name === undefined || each.name === name);
    if (same.some(each => each.topic === undefined || each.topic === topic)) return undefined;
    if (!BUILT_IN.has(name) && same.length === 0) return undefined; // `unknown_event_name`
    if (hostMentions(program, mentionOf(name))) return undefined;
    const sent = [
      ...(BUILT_IN.has(name) ? [''] : []),
      ...same.flatMap(each => (each.topic === undefined ? [] : [each.topic])),
    ];
    return {
      severity: 'warning',
      message: `This never runs: event '${name}' is only broadcast ${[...new Set(sent)].map(withTopic).join(' and ')}`,
      code: diagnosticCode('event-not-sent'),
      place: { node: handler, property: (topic ? 'eventTopic' : 'eventName') as never },
    };
  }

  /** The languages and timelines that the program asks the engine for, also through its actions */
  private checkNames(
    program: Program,
    handlers: readonly EventActionDefinition[],
    report: (entry: ActionImport | undefined, finding: Finding) => void
  ): void {
    const languages = extractLanguageCodes(program);
    const timelines = getTimelines(program).map(({ name }) => name);
    // An `on event` of the program, or its host module, can do something else with it
    const isHandled = (event: string) =>
      handlers.some(({ eventName }) => eventName === event) ||
      hostMentions(program, mentionOf(event));
    const check = (node: Expression, kind: string | undefined): Finding | undefined => {
      const name = kind === 'language' || kind === 'timeline' ? constantString(node) : undefined;
      if (name === undefined) return undefined;
      const known = kind === 'language' ? languages : timelines;
      if (known.includes(name)) return undefined;
      const suggestions = findSimilar(name, known);
      const [what, event, code] =
        kind === 'language'
          ? ['language', 'language-change', diagnosticCode('unknown-language')]
          : ['timeline', 'request-timeline-uri', diagnosticCode('unknown_navigate_target')];
      return {
        severity: isHandled(event) ? 'warning' : 'error',
        message: `The program has no ${what} '${name}', so the engine does nothing. It has: ${known.join(', ')}${hintOf(suggestions)}`,
        code,
        suggestions,
        place: { node },
      };
    };
    const inCall = (call: OperationCall, entry?: ActionImport): void => {
      const [list, event, topic] = call.args;
      if (getOperationCallName(call) === 'broadcastEvent') {
        const types = topic ? undefined : eventArguments(constantString(event) ?? '');
        for (const [index, { value, node }] of (list ? itemsOf(list) : []).entries()) {
          const type = types?.[index]?.type;
          const finding = type?.kind === 'base' ? check(value, type.text) : undefined;
          if (finding) report(entry, { ...finding, place: { node } });
        }
        return;
      }
      call.args.forEach((argument, index) => {
        const finding = check(argument, argumentTextKind(call, index));
        if (finding) report(entry, finding);
      });
    };
    for (const call of AstUtils.streamAst(program).filter(isOperationCall)) inCall(call);
    for (const { call, entry } of this.libraryCalls(program)) inCall(call, entry);
  }
}

/** What is wrong with the arguments of a broadcast, for the engine and for each that listens */
function argumentsOf(
  call: OperationCall,
  name: string,
  isOfEngine: boolean,
  heard: readonly EventActionDefinition[]
): readonly Finding[] {
  const [list] = call.args;
  const items = list ? itemsOf(list) : [];
  // A list that is only known while it plays
  if (items.length === 0 && !isArrayLiteral(list)) return [];
  const findings = (problems: readonly ArgumentProblem[], node: AstNode): readonly Finding[] =>
    problems.map(({ severity, message, suggestions, place, isRefused }) => ({
      severity,
      message,
      code: diagnosticCode(isRefused ? 'refused-value' : 'parameter_type'),
      suggestions,
      place: place ?? { node },
    }));
  const missing = (names: readonly string[], owner: string, isError = false): Finding => ({
    severity: isError ? 'error' : 'warning',
    message: `This broadcast of '${name}' has ${items.length} argument${items.length === 1 ? '' : 's'}, and ${owner} also takes ${names.map(each => `'${each}'`).join(', ')}`,
    code: diagnosticCode('event_argument_count_mismatch'),
    place: { node: list },
  });
  const expected = isOfEngine ? (eventArguments(name) ?? []) : [];
  const required = expected.slice(items.length).filter(({ optional }) => !optional);
  return [
    ...expected.flatMap((argument, index) =>
      items[index]
        ? findings(eventArgumentProblems(items[index].value, argument, name), items[index].node)
        : []
    ),
    ...(required.length > 0
      ? [
          missing(
            required.map(argument => argument.name),
            'the event',
            isCommand(name)
          ),
        ]
      : []),
    ...heard.flatMap(handler => {
      const left = handler.parameters.slice(Math.max(items.length, expected.length));
      return [
        ...(left.length > 0
          ? [
              missing(
                left.map(parameter => parameter.name),
                `action '${handler.name}'`
              ),
            ]
          : []),
        // The engine's own arguments have been checked
        ...handler.parameters.slice(expected.length).flatMap((parameter, index) => {
          const item = items[index + expected.length];
          return item
            ? findings(
                actionArgumentProblems(handler, parameter, item.value, call, false),
                item.node
              )
            : [];
        }),
      ];
    }),
  ];
}

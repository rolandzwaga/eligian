/** What the events of Eligius have as arguments (spec 072, phase 4) */
import { TIMELINE_EVENTS } from '../completion/metadata/timeline-events.generated.js';
import type { OperationCall } from '../generated/ast.js';
import { eligiusTypeToDslAnnotation } from '../utils/event-arg-types.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { ANY, base, meaning, named, type Type } from './types.js';

export interface EventArgument {
  readonly name: string;
  readonly type: Type;
  readonly optional: boolean;
}

/** What the engine itself does when the program broadcasts it, and does not do with anything else */
const COMMANDS: ReadonlyMap<string, readonly Type[]> = new Map([
  [
    'timeline-seek-request',
    [meaning(base('number'), { unit: 'seconds', minimum: 0, otherwise: 'nothing' })],
  ],
  ['request-timeline-uri', [base('string', 'timeline'), base('number')]],
  ['language-change', [base('string', 'language')]],
]);

export const isCommand = (event: string): boolean => COMMANDS.has(event);

/** The arguments of an event of Eligius; undefined for one of the program itself */
export function eventArguments(event: string): readonly EventArgument[] | undefined {
  return TIMELINE_EVENTS.find(({ name }) => name === event)?.args?.map((argument, index) => {
    const annotation = eligiusTypeToDslAnnotation(argument.type);
    const type = COMMANDS.get(event)?.[index] ?? (annotation ? named(annotation) : ANY);
    return { name: argument.name, type, optional: argument.optional === true };
  });
}

/** What `broadcastEvent([…], "timeline-seek-request")` asks of its list; undefined when unknown */
export function broadcastType(call: OperationCall): Type | undefined {
  const [, name, topic] = call.args;
  // The engine listens without a topic
  if (getOperationCallName(call) !== 'broadcastEvent' || topic || name?.$type !== 'StringLiteral') {
    return undefined;
  }
  const types = COMMANDS.get(name.value);
  return types && { kind: 'list', items: types };
}

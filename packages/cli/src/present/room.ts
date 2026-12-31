/**
 * Who hears whom while a presentation is given (spec 067, phase 5). The stage and the speaker are
 * trusted, the phones in the room are not:
 *
 * - what a phone sends goes to the stage only, with an anonymous sender that the phone cannot choose
 * - a phone can only send the messages that its own bundle sends
 * - the room itself keeps the last one of each `kept` message, so that no phone answers for the
 *   stage, and a phone that lost its connection gets what it missed
 */
import { randomUUID } from 'node:crypto';
import {
  type IMessageDeclaration,
  MESSAGE_PROTOCOL,
  readMessageEnvelope,
  type TMessageArgument,
} from 'eligius/messages';
import type { Limiter } from './limiter.js';

export type Role = 'stage' | 'speaker' | 'audience';
/** The messages of the programs, or what the speaker view and the stage tell each other */
export type Line = 'messages' | 'speaker';

export interface Member {
  readonly role: Role;
  /** Anonymous, and the same for every page of one phone */
  readonly id: string;
  /** Differs for every page load */
  readonly page: string;
}

export interface Delivery {
  readonly line: Line;
  readonly data: unknown;
  /** What a page that connects again says it had last */
  readonly id: string;
}

export type Posted = 'passed on' | 'too many' | { readonly refused: string };

export interface RoomOptions {
  /** The messages the stage knows */
  readonly stage: readonly IMessageDeclaration[];
  /** The messages a phone may send */
  readonly audience: readonly IMessageDeclaration[];
  readonly isAllowed: Limiter;
}

export interface Room {
  /** @param last - The `id` of the last delivery the page had, when it connects again */
  readonly join: (
    member: Member,
    deliver: (delivery: Delivery) => void,
    last?: string
  ) => () => void;
  /** The `id` of the last delivery there was */
  readonly last: () => string;
  readonly post: (member: Member, line: Line, data: unknown) => Posted;
}

interface Kept {
  readonly number: number;
  readonly from: string;
  readonly page: string;
  readonly args: readonly TMessageArgument[];
}

const ROOM = 'eligian-present';

export function createRoom({ stage, audience, isAllowed }: RoomOptions): Room {
  const members = new Set<{ member: Member; deliver: (delivery: Delivery) => void }>();
  /** Tells the numbers of this run from those of an earlier one */
  const run = randomUUID();
  let number = 0;
  const kept = {
    stage: new Map<string, Kept>(),
    audience: new Map<string, Kept>(),
  };
  const isKept = (name: string) => stage.some(known => known.name === name && known.kept === true);

  const deliver = (line: Line, data: unknown, isFor: (member: Member) => boolean) => {
    const delivery = { line, data, id: `${run}:${number}` };
    for (const { member, deliver } of members) if (isFor(member)) deliver(delivery);
  };
  const isPage = (page: string) => (member: Member) => member.page === page;
  const envelope = (from: string, name: string, args: readonly TMessageArgument[]) => ({
    eligius: MESSAGE_PROTOCOL,
    from,
    name,
    args,
  });

  /** What is kept for this member: the phones never hear each other */
  const keptFor = ({ role, page }: Member) =>
    [...(role === 'stage' ? [...kept.stage, ...kept.audience] : kept.stage)]
      .filter(([, message]) => message.page !== page)
      .sort(([, a], [, b]) => a.number - b.number);

  const passOn = (
    { role, page }: Member,
    from: string,
    name: string,
    args: readonly TMessageArgument[]
  ) => {
    number++;
    const side = role === 'stage' ? 'stage' : 'audience';
    if (isKept(name)) kept[side].set(name, { number, from, page, args });
    deliver(
      'messages',
      { ...envelope(from, name, args), kind: 'message' },
      member =>
        member.page !== page &&
        (member.role === 'stage' || (side === 'stage' && member.role === 'audience'))
    );
  };

  const postMessage = (member: Member, data: unknown): Posted => {
    const isStage = member.role === 'stage';
    const read = readMessageEnvelope(data, isStage ? stage : audience);
    if ('refused' in read) {
      const known = stage.find(({ name }) => name === read.name);
      return { refused: known ? `'${known.name}': ${read.refused}` : read.refused };
    }
    if (read.kind === 'message') {
      passOn(member, isStage ? (read.from ?? 'stage') : member.id, read.name, read.args);
    } else if (read.kind === 'hello') {
      for (const [name, { from, args }] of keptFor(member)) {
        deliver(
          'messages',
          { ...envelope(from, name, args), kind: 'kept', to: read.from },
          isPage(member.page)
        );
      }
    } else if (isStage && read.to === ROOM && !kept.stage.has(read.name)) {
      // This server was started again while the stage was on: its phones may have missed this one
      passOn(member, read.from ?? 'stage', read.name, read.args);
    }
    return 'passed on';
  };

  return {
    last: () => `${run}:${number}`,
    join: (member, send, last) => {
      const joined = { member, deliver: send };
      members.add(joined);
      if (last !== undefined) {
        const [lastRun, lastNumber] = last.split(':');
        const had = lastRun === run ? Number(lastNumber) : -1;
        for (const [name, { from, args, number }] of keptFor(member)) {
          if (number <= had) continue;
          send({
            line: 'messages',
            data: { ...envelope(from, name, args), kind: 'message' },
            id: `${run}:${number}`,
          });
        }
      }
      if (member.role === 'stage') {
        send({
          line: 'messages',
          data: { eligius: MESSAGE_PROTOCOL, kind: 'hello', from: ROOM },
          id: `${run}:${number}`,
        });
      }
      return () => void members.delete(joined);
    },
    post: (member, line, data) => {
      if (member.role === 'audience' && !isAllowed(member.id)) return 'too many';
      if (line === 'messages' && member.role !== 'speaker') return postMessage(member, data);
      if (line === 'speaker' && member.role !== 'audience') {
        deliver('speaker', data, ({ role, page }) => role !== 'audience' && page !== member.page);
        return 'passed on';
      }
      return { refused: 'this page may not send that' };
    },
  };
}

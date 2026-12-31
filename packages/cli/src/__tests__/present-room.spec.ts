/** Spec 067, phase 5: who hears whom in the room of `eligian present`, without a network. */
import type { IMessageDeclaration } from 'eligius/messages';
import { describe, expect, it } from 'vitest';
import { networkAddresses, secretCode } from '../present/address.js';
import { createLimiter } from '../present/limiter.js';
import { createRoom, type Delivery, type Line, type Role } from '../present/room.js';

const VOTE: IMessageDeclaration = { name: 'vote', argumentTypes: ['string'] };
const QUESTION: IMessageDeclaration = {
  name: 'question',
  argumentTypes: ['number'],
  kept: true,
};

const message = (name: string, ...args: unknown[]) => ({ eligius: 1, kind: 'message', name, args });

function openRoom(isAllowed: (sender: string) => boolean = () => true) {
  const room = createRoom({ stage: [VOTE, QUESTION], audience: [VOTE], isAllowed });
  let pages = 0;
  const enter = (role: Role, id: string = role, last?: string) => {
    const member = { role, id, page: `page${++pages}` };
    const got: Delivery[] = [];
    const leave = room.join(member, delivery => got.push(delivery), last);
    return {
      leave,
      got,
      heard: () =>
        got
          .map(({ data }) => data as { kind?: string; name?: string; args?: unknown[] })
          .filter(({ kind }) => kind !== 'hello')
          .map(({ name, args = [] }) => [name, ...args]),
      send: (data: unknown, line: Line = 'messages') => room.post(member, line, data),
    };
  };
  return { room, enter };
}

describe('the room of eligian present', () => {
  it('passes the stage on to everyone, and a phone to the stage only', () => {
    const { enter } = openRoom();
    const [stage, a, b] = [enter('stage'), enter('audience', 'a'), enter('audience', 'b')];

    expect(stage.send(message('question', 1))).toBe('passed on');
    expect(a.send(message('vote', 'A'))).toBe('passed on');

    expect(stage.heard()).toEqual([['vote', 'A']]);
    expect(a.heard()).toEqual([['question', 1]]);
    expect(b.heard()).toEqual([['question', 1]]);
  });

  it('says itself who sent a message, whatever the phone says', () => {
    const { enter } = openRoom();
    const [stage, phone] = [enter('stage'), enter('audience', 'phone-1')];

    phone.send({ ...message('vote', 'A'), from: 'somebody-else', extra: 1 });

    expect(stage.got[stage.got.length - 1]?.data).toEqual({
      ...message('vote', 'A'),
      from: 'phone-1',
    });
  });

  it.each([
    [
      'a message only the stage sends',
      message('question', 9),
      "'question': it is not declared here",
    ],
    ['one that nobody knows', message('stop'), 'it is not declared here'],
    [
      'a wrong argument',
      message('vote', 1),
      "'vote': it takes a string as argument 1, got a number",
    ],
    ['something else', 'stop', 'it is not a message of Eligius'],
  ])('refuses %s of a phone', (_, data, refused) => {
    const { enter } = openRoom();
    const [stage, phone, other] = [enter('stage'), enter('audience', 'a'), enter('audience', 'b')];

    expect(phone.send(data)).toEqual({ refused });
    expect([...stage.heard(), ...other.heard()]).toEqual([]);
  });

  it('does not let a phone answer for the stage', () => {
    const { enter } = openRoom();
    const [stage, liar] = [enter('stage'), enter('audience', 'liar')];
    const late = enter('audience', 'late');

    liar.send({ eligius: 1, kind: 'kept', to: 'late', name: 'vote', args: ['A'] });

    expect([...stage.heard(), ...late.heard()]).toEqual([]);
  });

  it('gives a phone that opens later the last kept message', () => {
    const { enter } = openRoom();
    const stage = enter('stage');
    stage.send(message('question', 1));
    stage.send(message('question', 2));
    enter('audience', 'a').send(message('vote', 'A'));
    const [late, other] = [enter('audience', 'late'), enter('audience', 'other')];

    late.send({ eligius: 1, kind: 'hello', from: 'engine' });

    expect(late.got).toMatchObject([
      { data: { kind: 'kept', to: 'engine', name: 'question', args: [2] } },
    ]);
    expect(other.got).toEqual([]);
  });

  it('gives a phone that connects again what it missed, and nothing it had', () => {
    const { room, enter } = openRoom();
    const stage = enter('stage');
    const phone = enter('audience', 'a');
    stage.send(message('question', 1));
    phone.leave();
    const last = phone.got[0].id;

    expect(enter('audience', 'a', last).heard()).toEqual([]);
    stage.send(message('question', 2));
    expect(enter('audience', 'a', last).heard()).toEqual([['question', 2]]);
    expect(enter('audience', 'a', room.last()).heard()).toEqual([]);
  });

  it('asks the stage again after a restart of the server', () => {
    const { enter } = openRoom();
    // Its last delivery was of the server before this one
    const phone = enter('audience', 'a', 'earlier:7');
    const stage = enter('stage', 'stage', 'earlier:9');
    const [hello] = stage.got;
    expect(hello.data).toMatchObject({ kind: 'hello' });

    const answer = { ...message('question', 3), kind: 'kept', to: 'eligian-present' };
    stage.send(answer);
    stage.send(answer);

    expect(phone.heard()).toEqual([['question', 3]]);
  });

  it('keeps what the speaker does away from the phones', () => {
    const { enter } = openRoom();
    const [stage, speaker, phone] = [enter('stage'), enter('speaker'), enter('audience', 'a')];

    expect(speaker.send({ type: 'ask' }, 'speaker')).toBe('passed on');
    expect(phone.send({ type: 'request' }, 'speaker')).toMatchObject({
      refused: expect.any(String),
    });
    expect(speaker.send(message('question', 5))).toMatchObject({ refused: expect.any(String) });

    expect(stage.got.filter(({ line }) => line === 'speaker')).toMatchObject([
      { data: { type: 'ask' } },
    ]);
    expect([...speaker.got, ...phone.got]).toEqual([]);
  });

  it('limits a phone, and not the stage or another phone', () => {
    let now = 0;
    const { enter } = openRoom(createLimiter({ rate: 5, burst: 3, now: () => now }));
    const [stage, a, b] = [enter('stage'), enter('audience', 'a'), enter('audience', 'b')];
    const vote = message('vote', 'A');

    expect([1, 2, 3, 4].map(() => a.send(vote))).toEqual([
      'passed on',
      'passed on',
      'passed on',
      'too many',
    ]);
    expect(b.send(vote)).toBe('passed on');
    for (let i = 0; i < 20; i++) expect(stage.send(message('question', i))).toBe('passed on');
    now = 200;
    expect([a.send(vote), a.send(vote)]).toEqual(['passed on', 'too many']);
  });
});

describe('the address', () => {
  const address = (address: string, internal = false) =>
    ({ address, internal, family: 'IPv4' }) as never;

  it('is that of the network first, and never of this computer only', () => {
    expect(
      networkAddresses({
        lo: [address('127.0.0.1', true)],
        docker0: [address('172.17.0.1')],
        eth1: [address('169.254.3.4')],
        ppp0: [address('100.64.0.9')],
        wlan0: [
          { address: 'fe80::1', internal: false, family: 'IPv6' } as never,
          address('192.168.1.20'),
        ],
      })
    ).toEqual(['192.168.1.20', '100.64.0.9', '172.17.0.1']);
  });

  it('has a secret part of eight letters that do not look alike', () => {
    const codes = Array.from({ length: 50 }, secretCode);
    expect(new Set(codes).size).toBe(50);
    for (const code of codes) expect(code).toMatch(/^[a-hjkmnp-z2-9]{8}$/);
  });
});

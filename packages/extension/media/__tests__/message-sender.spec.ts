/** The row that sends a message by hand (spec 067), with the real Eligius and relay. */
import { createMessageRelay, relayTransport } from '@eligian/shared-utils/message-relay';
import { Eventbus, type IMessagesConfiguration, MessageAdapter } from 'eligius';
import { expect, test, vi } from 'vitest';
import { showMessageSender } from '../message-sender.js';

const messages: IMessagesConfiguration = {
  channel: 'quiz',
  declarations: [
    { name: 'vote', argumentTypes: ['string'] },
    { name: 'question', argumentTypes: ['number', 'boolean'], kept: true },
  ],
};

/** A presentation on the relay, and what it receives. */
function presentation(relay: ReturnType<typeof createMessageRelay>) {
  const received: unknown[] = [];
  const eventbus = new Eventbus();
  for (const { name, argumentTypes = [] } of messages.declarations) {
    // Without the sender, which comes last
    const receive = (...args: unknown[]) =>
      received.push([name, ...args.slice(0, argumentTypes.length)]);
    eventbus.on('message', receive, name);
  }
  let initialized = () => {};
  const adapter = new MessageAdapter(
    {
      on: ((_: string, handler: () => void) => {
        initialized = handler;
        return () => {};
      }) as never,
    },
    eventbus,
    messages,
    relayTransport(relay, 'engine')
  );
  adapter.connect();
  initialized();
  return received;
}

function newRow() {
  const row = document.createElement('form');
  document.body.replaceChildren(row);
  const parts = () => ({
    select: row.querySelector('select') as HTMLSelectElement,
    inputs: [...row.querySelectorAll('input')],
  });
  const choose = (name: string) => {
    parts().select.value = name;
    parts().select.dispatchEvent(new Event('change'));
  };
  const submit = () => row.dispatchEvent(new Event('submit', { cancelable: true }));
  return { row, parts, choose, submit };
}

test('a message by hand arrives with values of the declared types', async () => {
  const relay = createMessageRelay();
  const received = presentation(relay);
  const { row, parts, choose, submit } = newRow();
  showMessageSender(row, messages, relayTransport(relay, 'hand'));
  expect(row.hidden).toBe(false);

  parts().inputs[0].value = 'A';
  submit();
  choose('question');
  parts().inputs[0].value = '2';
  parts().inputs[1].checked = true;
  submit();
  await vi.waitFor(() =>
    expect(received).toEqual([
      ['vote', 'A'],
      ['question', 2, true],
    ])
  );

  // One that opens later gets the kept message
  const later = presentation(relay);
  await vi.waitFor(() => expect(later).toEqual([['question', 2, true]]));
});

test('a recompile keeps what was typed, and does not send twice', async () => {
  const relay = createMessageRelay();
  const received = presentation(relay);
  const { row, parts, submit } = newRow();
  showMessageSender(row, messages, relayTransport(relay, 'hand'));
  parts().inputs[0].value = 'B';
  showMessageSender(row, structuredClone(messages), relayTransport(relay, 'hand'));
  submit();
  await vi.waitFor(() => expect(received).toEqual([['vote', 'B']]));
});

test('a presentation without messages has no row', () => {
  const { row } = newRow();
  showMessageSender(row, undefined, relayTransport(createMessageRelay(), 'hand'));
  expect(row.hidden).toBe(true);
});

/** The messages between the programs of one `eligian dev` (spec 067) */
import { fileURLToPath } from 'node:url';
import { createMessageRelay, parseRelayedMessage } from '@eligian/shared-utils/message-relay';
import { describe, expect, it } from 'vitest';
import { type DevServer, startDevServer } from '../dev/dev-server.js';

describe('the message relay', () => {
  it('gives a message to every other page, until it leaves', () => {
    const relay = createMessageRelay();
    const got: string[] = [];
    const join = (page: string) =>
      relay.join(page, ({ data }) => void got.push(`${page} ${String(data)}`));
    join('a');
    join('b');
    const leave = join('c');
    relay.send({ from: 'a', channel: 'x', data: 1 });
    leave();
    relay.send({ from: 'b', channel: 'x', data: 2 });
    expect(got).toEqual(['b 1', 'c 1', 'a 2']);
  });

  it('reads only what a page sends', () => {
    expect(parseRelayedMessage({ from: 'a', channel: 'x', data: [1] })).toEqual({
      from: 'a',
      channel: 'x',
      data: [1],
    });
    for (const wrong of [undefined, null, 'a', { from: 'a' }, { from: 1, channel: 'x' }]) {
      expect(parseRelayedMessage(wrong)).toBeUndefined();
    }
  });

  it('takes messages only from the page of the server itself', async () => {
    const sent: unknown[] = [];
    const relay = createMessageRelay();
    relay.join('other', ({ data }) => void sent.push(data));
    const entry = new URL('../../../../examples/live-quiz/phone.eligian', import.meta.url);
    let server: DevServer | undefined;
    try {
      server = await startDevServer(fileURLToPath(entry), {
        port: 0,
        relay,
      });
      const { origin } = new URL(server.url);
      const post = async (data: string, headers: Record<string, string>) =>
        (await fetch(`${origin}/__eligian/messages`, { method: 'POST', body: data, headers }))
          .status;
      const body = JSON.stringify({ from: 'page', channel: 'x', data: 'hi' });
      expect(await post(body, {})).toBe(403);
      expect(await post(body, { Origin: 'http://localhost:1' })).toBe(403);
      expect(await post('{}', { Origin: origin })).toBe(400);
      expect(await post(body, { Origin: origin })).toBe(204);
      expect(sent).toEqual(['hi']);
    } finally {
      await server?.close();
    }
  });
});

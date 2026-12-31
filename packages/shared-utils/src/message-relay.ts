/**
 * Passes the messages of presentations on (spec 067) where a `BroadcastChannel` does not reach:
 * between the pages of one `eligian dev phone.eligian stage.eligian`, which have a port, and so an
 * address, of their own, between the previews in VS Code, and in the scenarios of `eligian smoke`.
 */
export interface RelayedMessage {
  /** The page that sent it, which does not get it back */
  readonly from: string;
  readonly channel: string;
  readonly data: unknown;
}

export interface MessageRelay {
  /** `deliver` gets what the other pages send, until the returned function is called */
  readonly join: (page: string, deliver: (message: RelayedMessage) => void) => () => void;
  readonly send: (message: RelayedMessage) => void;
}

export function createMessageRelay(): MessageRelay {
  const pages = new Set<{ page: string; deliver: (message: RelayedMessage) => void }>();
  return {
    join: (page, deliver) => {
      const member = { page, deliver };
      pages.add(member);
      return () => void pages.delete(member);
    },
    send: message => {
      for (const { page, deliver } of pages) if (page !== message.from) deliver(message);
    },
  };
}

/** A page on the relay as a transport of Eligius (its `IMessageTransport`). */
export const relayTransport = (relay: MessageRelay, page: string) => (channel: string) => {
  let leave = () => {};
  return {
    // Later, as a `BroadcastChannel`: the sender is done before anyone reacts
    send: (data: unknown) => queueMicrotask(() => relay.send({ from: page, channel, data })),
    onReceive: (handler: (data: unknown) => void) => {
      leave = relay.join(page, message => {
        if (message.channel === channel) handler(message.data);
      });
    },
    close: () => leave(),
  };
};

export function parseRelayedMessage(body: unknown): RelayedMessage | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { from, channel, data } = body as Record<string, unknown>;
  return typeof from === 'string' && typeof channel === 'string'
    ? { from, channel, data }
    : undefined;
}

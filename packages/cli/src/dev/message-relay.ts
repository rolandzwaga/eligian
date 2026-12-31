/**
 * The messages between the programs of one `eligian dev phone.eligian stage.eligian` (spec 067).
 * Each program has a port, and so an address, of its own, and a `BroadcastChannel` does not leave
 * an address. The page posts what it sends to its server, and every other page of these servers
 * gets it as the server-sent event `message`.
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

export function parseRelayedMessage(body: unknown): RelayedMessage | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { from, channel, data } = body as Record<string, unknown>;
  return typeof from === 'string' && typeof channel === 'string'
    ? { from, channel, data }
    : undefined;
}

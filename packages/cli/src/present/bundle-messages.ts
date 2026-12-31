/**
 * The messages of a bundle, in a file of its own beside the page: `eligian present` reads from it
 * what the phones in the room may send (spec 067, phase 5). A browser never asks for it.
 */
import { operationLists } from '@eligian/language';
import type { IEngineConfiguration } from 'eligius';

export const MESSAGES_FILE = 'messages.json';

export interface BundleMessages {
  readonly channel: string;
  readonly declarations: NonNullable<IEngineConfiguration['messages']>['declarations'];
  /** The messages that the program itself sends; what a host module sends cannot be seen */
  readonly sends: readonly string[];
}

export function messagesOfBundle(config: IEngineConfiguration): BundleMessages | undefined {
  if (!config.messages) return undefined;
  const sent = new Set(
    operationLists(config)
      .flatMap(({ operations }) => operations)
      .filter(({ systemName }) => systemName === 'sendMessage')
      .map(({ operationData }) => operationData?.messageName)
  );
  const { channel, declarations } = config.messages;
  return {
    channel,
    declarations,
    sends: declarations.map(({ name }) => name).filter(name => sent.has(name)),
  };
}

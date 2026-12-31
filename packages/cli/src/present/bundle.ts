/** Reads the bundles that `eligian present` serves, and whether they fit together. */
import * as fs from 'node:fs/promises';
import * as path from 'node:path';
import { type BundleMessages, MESSAGES_FILE } from './bundle-messages.js';

export class PresentError extends Error {}

export interface PresentedBundle {
  readonly directory: string;
  readonly hasSpeakerView: boolean;
  readonly messages?: BundleMessages;
}

const exists = (file: string) =>
  fs.access(file).then(
    () => true,
    () => false
  );

export async function readBundle(directory: string): Promise<PresentedBundle> {
  const at = path.resolve(directory);
  const file = (name: string) => path.join(at, name);
  if (!(await exists(file('index.html'))) || !(await exists(file('bundle.js')))) {
    const hint = directory.endsWith('.eligian')
      ? `make one first: eligian ${directory} --bundle`
      : 'a directory that eligian --bundle has made';
    throw new PresentError(`${directory} is not a bundle (${hint})`);
  }
  const text = await fs.readFile(file(MESSAGES_FILE), 'utf8').catch(() => undefined);
  return {
    directory: at,
    hasSpeakerView: await exists(file('speaker.html')),
    ...(text === undefined ? {} : { messages: JSON.parse(text) as BundleMessages }),
  };
}

/** The messages a phone may send: the ones its own program sends. */
export function audienceDeclarations({
  messages,
}: PresentedBundle): BundleMessages['declarations'] {
  return (messages?.declarations ?? []).filter(({ name }) => messages?.sends.includes(name));
}

/** Fails for two bundles that would never hear each other. */
export function assertSameChannel(stage: PresentedBundle, audience: PresentedBundle): void {
  const [own, theirs] = [stage.messages, audience.messages];
  if (!own || !theirs) {
    const without = own ? audience : stage;
    throw new PresentError(
      `${without.directory} has no messages: its program needs a channel, and a bundle made by this version of eligian`
    );
  }
  if (own.channel !== theirs.channel) {
    throw new PresentError(
      `the two are on different channels: "${own.channel}" and "${theirs.channel}"`
    );
  }
}

/**
 * Sends a package to Edge Add-ons and waits for the answer (.github/workflows/publish-devtools.yml).
 *
 *   EDGE_PRODUCT_ID=… EDGE_CLIENT_ID=… EDGE_API_KEY=… \
 *     node packages/devtools/scripts/publish-edge.ts <package.zip> [--dry-run]
 *
 * `wxt submit`, which does Chrome and Firefox, does not ask Edge whether the submission was
 * accepted: a refusal (another version is in review) would pass for a success. Its dry run does
 * not look at the key either.
 *
 * Runs without a build: only types that Node can strip.
 *
 * https://learn.microsoft.com/en-us/microsoft-edge/extensions/update/api/addons-api-reference
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export interface EdgeStore {
  readonly productId: string;
  readonly clientId: string;
  readonly apiKey: string;
  /** For the tests */
  readonly api?: string;
  readonly pollMs?: number;
  readonly timeoutMs?: number;
}

interface Operation {
  readonly status?: string;
  readonly message?: string | null;
  readonly errorCode?: string | null;
  readonly errors?: readonly { readonly message?: string }[] | null;
}

const API = 'https://api.addons.microsoftedge.microsoft.com';

/** What the user can do about it, for the refusals that are not about the package */
const ADVICE: Readonly<Record<string, string>> = {
  InProgressSubmission:
    'Another version is in review. Wait for it, or cancel it in Partner Center.',
  NoModulesUpdated: 'Nothing is different from the version in the store. Raise the version.',
  CreateNotAllowed: 'The first version has to be submitted by hand in Partner Center.',
};

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function client({ productId, clientId, apiKey, api = API }: EdgeStore) {
  return async (path: string, init: RequestInit = {}): Promise<Response> => {
    const response = await fetch(`${api}/v1/products/${productId}/submissions${path}`, {
      ...init,
      headers: { ...init.headers, Authorization: `ApiKey ${apiKey}`, 'X-ClientID': clientId },
    });
    // The reference says 401; for a wrong key it was 403 (2026-12-26)
    if (response.status === 401 || response.status === 403) {
      throw new Error(
        'Edge refuses the API key. It can have expired: make a new one in Partner Center (Publish API).'
      );
    }
    return response;
  };
}

type Client = ReturnType<typeof client>;

/** Starts an operation; Edge names it in the `Location` header. */
async function start(send: Client, path: string, init: RequestInit): Promise<string> {
  const response = await send(path, { method: 'POST', ...init });
  // The id, or an address that ends with it
  const operation = response.headers.get('location')?.split('/').pop();
  if (response.status !== 202 || !operation) {
    throw new Error(`Edge answered ${response.status}: ${await response.text()}`);
  }
  return operation;
}

async function finish(
  send: Client,
  path: string,
  { pollMs = 5000, timeoutMs = 600_000 }: EdgeStore
): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const response = await send(path);
    if (!response.ok) {
      throw new Error(`Edge answered ${response.status}: ${await response.text()}`);
    }
    const { status, message, errorCode, errors } = (await response.json()) as Operation;
    if (status === 'Succeeded') return;
    if (status === 'Failed') {
      const details = [errorCode, message, ...(errors ?? []).map(error => error.message)];
      const advice = ADVICE[errorCode ?? ''];
      throw new Error([...details, advice].filter(Boolean).join('\n'));
    }
    await wait(pollMs);
  }
  throw new Error('Edge gave no answer in time. Look in Partner Center before you try again.');
}

/** Only looks whether Edge accepts the key: it knows no operation with this id. */
export async function checkKey(store: EdgeStore): Promise<void> {
  const response = await client(store)('/operations/00000000-0000-0000-0000-000000000000');
  if (!response.ok && response.status !== 404) {
    throw new Error(`Edge answered ${response.status}: ${await response.text()}`);
  }
}

export async function publish(
  store: EdgeStore,
  zip: Uint8Array<ArrayBuffer>,
  notes: string
): Promise<void> {
  const send = client(store);
  const upload = await start(send, '/draft/package', {
    body: zip,
    headers: { 'Content-Type': 'application/zip' },
  });
  await finish(send, `/draft/package/operations/${upload}`, store);
  const submission = await start(send, '', {
    body: notes,
    headers: { 'Content-Type': 'text/plain' },
  });
  await finish(send, `/operations/${submission}`, store);
}

async function main(args: readonly string[]): Promise<void> {
  const file = args.find(arg => !arg.startsWith('--'));
  const setting = (name: string) => {
    const value = process.env[name];
    if (!value) throw new Error(`${name} is not set`);
    return value;
  };
  if (!file) throw new Error('Which package?');
  const store = {
    productId: setting('EDGE_PRODUCT_ID'),
    clientId: setting('EDGE_CLIENT_ID'),
    apiKey: setting('EDGE_API_KEY'),
  };
  const zip = new Uint8Array(await readFile(file));
  if (args.includes('--dry-run')) {
    await checkKey(store);
    console.log(`Edge accepts the key. Not sent: ${file}`);
    return;
  }
  const notes = await readFile(new URL('../store/review-notes.txt', import.meta.url), 'utf8');
  await publish(store, zip, notes);
  console.log('Edge has the new version and reviews it.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}

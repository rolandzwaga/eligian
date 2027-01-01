/**
 * `eligian present` (spec 067, phase 5): a presentation on this computer, and the bundle for the
 * phones on the network. Two servers, so that the one on the network has nothing of the stage:
 *
 * - on `localhost`: the stage, its speaker view and the page to join
 * - on the network: under a secret path, the bundle of the audience; under a second one, and only
 *   when asked, the speaker view
 *
 * Only what a bundle consists of is served, never a source.
 */
import { createHash, randomBytes } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as http from 'node:http';
import * as path from 'node:path';
import { listen, parseJson, readBody } from '../http.js';
import { decodedPath, fileBelow, MIME, serveFile } from '../serve-file.js';
import { secretCode } from './address.js';
import {
  assertSameChannel,
  audienceDeclarations,
  PresentError,
  type PresentedBundle,
} from './bundle.js';
import { joinPage } from './join-page.js';
import { createLimiter } from './limiter.js';
import { createRoom, type Delivery, type Member, type Role } from './room.js';

export interface PresentOptions {
  readonly stage: PresentedBundle;
  readonly audience?: PresentedBundle;
  /** Also give the speaker view to a phone, at a secret address of its own */
  readonly speaker?: boolean;
  /** The first port to try, for both servers */
  readonly port: number;
  /** The address of this computer on the network: what is listened on, and in the QR code */
  readonly host: string;
  readonly log?: (line: string) => void;
}

export interface PresentServer {
  /** For the big screen */
  readonly stageUrl: string;
  readonly joinUrl?: string;
  /** For the phones in the room */
  readonly audienceUrl?: string;
  /** For the phone of the speaker */
  readonly speakerUrl?: string;
  /** How many phones are connected */
  readonly phones: () => number;
  readonly close: () => Promise<void>;
}

/** Of one phone. Nobody taps faster, and a script gets no further */
const PHONE_LIMIT = { rate: 5, burst: 10 };
/** Of one address: a room behind one router can have the same one */
const ADDRESS_LIMIT = { rate: 100, burst: 300 };
const MAX_CONNECTIONS = 1000;
const MAX_CONNECTIONS_OF_ADDRESS = 300;
const MAX_CONNECTIONS_OF_PHONE = 5;
const MAX_MESSAGE_BYTES = 16 * 1024;
/** A phone that does not read what it gets is cut off */
const MAX_UNREAD_BYTES = 1024 * 1024;
const ALIVE_MS = 10_000;

const PHONE_COOKIE = 'eligian_phone';
const PAGE_ID = /^[a-z0-9-]{1,64}$/;
/** Only what `--bundle` makes and a browser asks for: no source map, not `messages.json` */
const BUNDLE_FILE = /^(bundle\.js|assets\/.+)$/;

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  // The secret path is nothing for another site
  'Referrer-Policy': 'same-origin',
  'X-Robots-Tag': 'noindex',
};

const isIp = (host: string) => /^[\d.]+$/.test(host);

export async function startPresentServer(options: PresentOptions): Promise<PresentServer> {
  const { stage, audience, speaker = false, host, log = () => {} } = options;
  if (audience) assertSameChannel(stage, audience);
  if (speaker && !stage.hasSpeakerView) {
    throw new PresentError(
      `${stage.directory} has no speaker view: make the bundle with --bundle --speaker`
    );
  }

  const room = createRoom({
    stage: stage.messages?.declarations ?? [],
    audience: audience ? audienceDeclarations(audience) : [],
    isAllowed: createLimiter(PHONE_LIMIT),
  });
  const isAddressAllowed = createLimiter(ADDRESS_LIMIT);
  const salt = randomBytes(16);
  const connections = new Set<{
    readonly member: Member;
    readonly address: string;
    readonly response: http.ServerResponse;
  }>();
  const ofPhones = () => [...connections].filter(({ member }) => member.role === 'audience');

  /** Every reason once: a room full of phones would fill the terminal */
  const reported = new Set<string>();
  const report = (text: string) => {
    if (reported.has(text)) return;
    reported.add(text);
    log(text);
  };
  let counted = 0;
  const phones = () => new Set(ofPhones().map(({ member }) => member.id)).size;
  const reportPhones = () => {
    const count = phones();
    if (count !== counted) log(`${count} phone${count === 1 ? '' : 's'} connected`);
    counted = count;
  };

  const events = (
    request: http.IncomingMessage,
    response: http.ServerResponse,
    member: Member,
    last: string | undefined
  ) => {
    const address = request.socket.remoteAddress ?? '';
    // The page it was before the network went away
    for (const open of connections) {
      if (open.member.page === member.page && open.member.id === member.id) open.response.end();
    }
    if (member.role === 'audience') {
      const others = ofPhones();
      const isFull =
        others.length >= MAX_CONNECTIONS ||
        others.filter(other => other.address === address).length >= MAX_CONNECTIONS_OF_ADDRESS;
      if (isFull) report('there are too many phones: more of them cannot connect');
      if (
        isFull ||
        others.filter(({ member: { id } }) => id === member.id).length >= MAX_CONNECTIONS_OF_PHONE
      ) {
        answer(response, 503, 'There are too many connections.');
        return;
      }
    }
    response.writeHead(200, {
      ...HEADERS,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-store',
      Connection: 'keep-alive',
    });
    const connection = { member, address, response };
    connections.add(connection);
    const write = (event: string, id: string, data: unknown) => {
      if (response.writableLength > MAX_UNREAD_BYTES) response.destroy();
      else response.write(`event: ${event}\nid: ${id}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    response.write('retry: 1000\n\n');
    const leave = room.join(
      member,
      ({ id, line, data }: Delivery) => write('message', id, { line, data }),
      last
    );
    write('ready', room.last(), {});
    response.on('close', () => {
      leave();
      connections.delete(connection);
    });
  };

  const message = async (
    request: http.IncomingMessage,
    response: http.ServerResponse,
    member: Member
  ) => {
    const body = await readBody(request, MAX_MESSAGE_BYTES);
    if (body === undefined) {
      answer(response, 413, 'It is too long.');
      return;
    }
    const sent = parseJson(body) as { readonly line?: unknown; readonly data?: unknown } | null;
    if (typeof sent !== 'object' || (sent?.line !== 'messages' && sent?.line !== 'speaker')) {
      answer(response, 400, 'It is not a message.');
      return;
    }
    const posted = room.post(member, sent.line, sent.data);
    if (posted === 'passed on') {
      response.writeHead(204, HEADERS).end();
    } else if (posted === 'too many') {
      report('a phone sends too many messages: some of them are not passed on');
      answer(response, 429, 'There were too many.');
    } else {
      report(
        `a message ${member.role === 'audience' ? 'of a phone' : 'of the stage'} is not passed on: ${posted.refused}`
      );
      answer(response, 403, posted.refused);
    }
  };

  /** What a page of a role may ask for, below its own path. */
  const serve = async (
    request: http.IncomingMessage,
    response: http.ServerResponse,
    role: Role,
    base: string,
    file: string,
    url: URL
  ) => {
    const isRead = request.method === 'GET' || request.method === 'HEAD';
    if (file === '__eligian/events' || file === '__eligian/messages') {
      const page = url.searchParams.get('page') ?? '';
      const id = role === 'audience' ? phoneOf(request, salt) : role;
      const isMessage = file === '__eligian/messages';
      const isOwn =
        !isMessage ||
        (request.method === 'POST' && request.headers.origin === `http://${request.headers.host}`);
      if (id === undefined || !PAGE_ID.test(page) || !isOwn || (!isMessage && !isRead)) {
        answer(response, 403, 'This is not a page of the presentation.');
        return;
      }
      const member = { role, id, page };
      if (isMessage) {
        await message(request, response, member);
      } else {
        const header = request.headers['last-event-id'];
        const last = typeof header === 'string' ? header : url.searchParams.get('last');
        events(request, response, member, last ?? undefined);
      }
      return;
    }
    if (!isRead) {
      answer(response, 405, 'Only GET.');
      return;
    }
    if (file === '__eligian/relay.js') {
      response.writeHead(200, { ...HEADERS, 'Content-Type': MIME['.js'] });
      response.end(await relayScript());
      return;
    }
    const { directory } = role === 'audience' && audience ? audience : stage;
    const isPage =
      role === 'speaker'
        ? file === ''
        : file === '' || file === 'index.html' || (role === 'stage' && file === 'speaker.html');
    if (isPage) {
      const name = role === 'speaker' ? 'speaker.html' : file || 'index.html';
      const html = await fs.readFile(path.join(directory, name), 'utf8').catch(() => undefined);
      if (html === undefined) {
        answer(response, 404, 'Not found');
        return;
      }
      if (role === 'audience' && phoneOf(request, salt) === undefined) {
        // Only this server reads it, and it says nothing about who it is
        const cookie = `${PHONE_COOKIE}=${randomBytes(16).toString('hex')}`;
        response.setHeader('Set-Cookie', `${cookie}; Path=${base}; HttpOnly; SameSite=Lax`);
      }
      response.writeHead(200, {
        ...HEADERS,
        'Content-Type': MIME['.html'],
        'Cache-Control': 'no-store',
      });
      response.end(withRelay(html, base, role, speaker && role !== 'audience'));
      return;
    }
    // The list is for the file that is served: an encoded slash can hide a `..` from the address
    const target = fileBelow(directory, file);
    const own = target && path.relative(directory, target).split(path.sep).join('/');
    if (role === 'speaker' || !target || !own || !BUNDLE_FILE.test(own)) {
      answer(response, 404, 'Not found');
      return;
    }
    for (const [name, value] of Object.entries(HEADERS)) response.setHeader(name, value);
    await serveFile(target, request, response);
  };

  const handler =
    (
      handle: (
        request: http.IncomingMessage,
        response: http.ServerResponse,
        url: URL,
        pathname: string
      ) => Promise<void>
    ): http.RequestListener =>
    (request, response) => {
      const url = parseUrl(request.url);
      if (!url) {
        answer(response, 400, 'Not an address');
        return;
      }
      handle(request, response, url.url, url.pathname).catch(error => {
        log(`could not answer: ${error instanceof Error ? error.message : error}`);
        if (response.headersSent) response.destroy();
        else answer(response, 500, 'Something went wrong.');
      });
    };

  const codes = { audience: secretCode(), speaker: secretCode() };
  let audienceUrl: string | undefined;

  const local = http.createServer(
    handler(async (request, response, url, pathname) => {
      // No other host name that leads here (DNS rebinding)
      if (request.headers.host !== new URL(stageUrl).host) {
        answer(response, 403, 'Not here');
        return;
      }
      if (pathname === '/join' && audienceUrl) {
        response.writeHead(200, { ...HEADERS, 'Content-Type': MIME['.html'] });
        response.end(joinPage(audienceUrl));
        return;
      }
      await serve(request, response, 'stage', '/', pathname.slice(1), url);
    })
  );
  const network = http.createServer(
    { requestTimeout: 20_000, headersTimeout: 10_000 },
    handler(async (request, response, url, pathname) => {
      const [, code, ...rest] = pathname.split('/');
      const role =
        audience && code === codes.audience
          ? 'audience'
          : speaker && code === codes.speaker
            ? 'speaker'
            : undefined;
      if (!role) {
        answer(response, 404, 'Not found');
        return;
      }
      if (role === 'audience' && request.method === 'POST') {
        if (!isAddressAllowed(request.socket.remoteAddress ?? '')) {
          answer(response, 429, 'There were too many.');
          return;
        }
      }
      if (rest.length === 0) {
        response.writeHead(308, { ...HEADERS, Location: `/${code}/` }).end();
        return;
      }
      await serve(request, response, role, `/${code}/`, rest.join('/'), url);
    })
  );
  network.maxConnections = 2 * MAX_CONNECTIONS;

  const stageUrl = `http://localhost:${await listen(local, options.port)}/`;
  const close = async () => {
    clearInterval(alive);
    for (const { response } of connections) response.end();
    for (const server of [local, network]) {
      if (!server.listening) continue;
      const closed = new Promise<void>(resolve => server.close(() => resolve()));
      server.closeAllConnections();
      await closed;
    }
  };
  const alive = setInterval(() => {
    for (const { response } of connections) response.write('event: alive\ndata: {}\n\n');
    reportPhones();
  }, ALIVE_MS);

  let speakerUrl: string | undefined;
  if (audience || speaker) {
    try {
      const port = await listen(
        network,
        Number(new URL(stageUrl).port) + 1,
        isIp(host) ? host : '0.0.0.0'
      );
      if (audience) audienceUrl = `http://${host}:${port}/${codes.audience}/`;
      if (speaker) speakerUrl = `http://${host}:${port}/${codes.speaker}/`;
    } catch (error) {
      await close();
      throw error;
    }
  }

  return {
    stageUrl,
    joinUrl: audienceUrl && `${stageUrl}join`,
    audienceUrl,
    speakerUrl,
    phones,
    close,
  };
}

function answer(response: http.ServerResponse, status: number, text: string): void {
  response.writeHead(status, { ...HEADERS, 'Content-Type': MIME['.txt'] }).end(text);
}

function parseUrl(address = '/'): { readonly url: URL; readonly pathname: string } | undefined {
  try {
    const url = new URL(address, 'http://localhost');
    const pathname = decodedPath(url);
    return pathname === undefined ? undefined : { url, pathname };
  } catch {
    return undefined;
  }
}

/** The sender in the messages of this phone: no other phone can work out its cookie from it. */
function phoneOf(request: http.IncomingMessage, salt: Buffer): string | undefined {
  const cookie = (request.headers.cookie ?? '')
    .split(/; */)
    .find(part => part.startsWith(`${PHONE_COOKIE}=`));
  const token = cookie?.slice(PHONE_COOKIE.length + 1);
  return token !== undefined && /^[0-9a-f]{32}$/.test(token)
    ? createHash('sha256').update(salt).update(token).digest('hex').slice(0, 16)
    : undefined;
}

/** In front of everything else, because the bundle and the speaker view open their channels. */
function withRelay(html: string, base: string, role: Role, speaker: boolean): string {
  const tag = `<script src="${base}__eligian/relay.js" data-role="${role}"${speaker ? ' data-speaker' : ''}></script>`;
  return html.replace(/<head[^>]*>/i, head => `${head}\n${tag}`);
}

let script: Promise<string> | undefined;

/** Beside the CLI's bundle, or from the sources when the tests run. */
function relayScript(): Promise<string> {
  const bundled = import.meta.url.endsWith('/dist/cli.mjs');
  const file = new URL(
    bundled ? './present-page.js' : '../../dist/present-page.js',
    import.meta.url
  );
  script ??= fs.readFile(file, 'utf8');
  return script;
}

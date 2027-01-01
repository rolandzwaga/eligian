/**
 * Spec 067, phase 5: what the two servers of `eligian present` give to whom, over real
 * connections. The browser is in `live-quiz.spec.ts`.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import * as http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBundle } from '../present/bundle.js';
import type { BundleMessages } from '../present/bundle-messages.js';
import { type PresentServer, startPresentServer } from '../present/present-server.js';

const MESSAGES: BundleMessages = {
  channel: 'quiz',
  declarations: [
    { name: 'vote', argumentTypes: ['string'] },
    { name: 'question', argumentTypes: ['number'], kept: true },
  ],
  sends: ['vote'],
};

const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const undo of cleanup.splice(0).reverse()) await undo();
});

function bundle(name: string, messages: BundleMessages | undefined, files: string[] = []): string {
  const parent = mkdtempSync(join(tmpdir(), 'eligian-present-'));
  cleanup.push(() => rmSync(parent, { recursive: true, force: true }));
  writeFileSync(join(parent, 'main.eligian'), 'source');
  const directory = join(parent, name);
  mkdirSync(join(directory, 'assets'), { recursive: true });
  const page = `<!DOCTYPE html><html><head><title>${name}</title></head><body></body></html>`;
  for (const file of ['index.html', ...files]) writeFileSync(join(directory, file), page);
  writeFileSync(join(directory, 'bundle.js'), `// ${name}`);
  writeFileSync(join(directory, 'bundle.js.map'), 'source map');
  writeFileSync(join(directory, 'assets', 'film.mp4'), '0123456789');
  if (messages) writeFileSync(join(directory, 'messages.json'), JSON.stringify(messages));
  return directory;
}

async function present(speaker = true): Promise<{ server: PresentServer; log: string[] }> {
  const log: string[] = [];
  const server = await startPresentServer({
    stage: await readBundle(
      bundle('stage', { ...MESSAGES, sends: ['question'] }, ['speaker.html'])
    ),
    audience: await readBundle(bundle('phone', MESSAGES)),
    speaker,
    port: 0,
    host: '127.0.0.1',
    log: line => log.push(line),
  });
  cleanup.push(server.close);
  return { server, log };
}

interface Answer {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  readonly body: string;
}

/** `fetch` changes the path and the headers that matter here. */
function ask(
  url: string,
  {
    path,
    body,
    ...options
  }: { path?: string; method?: string; headers?: http.OutgoingHttpHeaders; body?: string } = {}
): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const { hostname, port, pathname, search } = new URL(url);
    http
      .request({ ...options, host: hostname, port, path: path ?? pathname + search }, response => {
        let text = '';
        response.on('data', chunk => {
          text += chunk;
        });
        response.on('end', () =>
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body: text })
        );
      })
      .on('error', reject)
      .end(body);
  });
}

const cookieOf = async (url: string) =>
  String((await ask(url)).headers['set-cookie']?.[0]).split(';')[0];

let pages = 0;
/** A page as the relay client makes it: events down, `POST` up. */
async function openPage(url: string, cookie = '') {
  const page = `page-${++pages}`;
  const at = (name: string) => `${url}__eligian/${name}?page=${page}`;
  const headers = { cookie, origin: new URL(url).origin };
  const got: { readonly line: string; readonly data: Record<string, unknown> }[] = [];
  const request = http.get(at('events'), { headers });
  cleanup.push(() => request.destroy());
  await new Promise<void>((resolve, reject) => {
    request.on('error', reject);
    request.on('response', response => {
      if (response.statusCode !== 200) reject(new Error(String(response.statusCode)));
      let text = '';
      response.on('error', () => {});
      response.setEncoding('utf8').on('data', chunk => {
        const events = (text + chunk).split('\n\n');
        text = events.pop() ?? '';
        for (const event of events) {
          if (event.includes('event: ready')) resolve();
          if (event.includes('event: message')) got.push(JSON.parse(event.split('data: ')[1]));
        }
      });
    });
  });
  request.on('error', () => {});
  return {
    got,
    heard: () => got.filter(({ data }) => data.kind === 'message').map(({ data }) => data),
    send: (name: string, ...args: unknown[]) =>
      ask(at('messages'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          line: 'messages',
          data: { eligius: 1, kind: 'message', name, args },
        }),
      }),
  };
}

describe('the servers of eligian present', () => {
  it('give each page its own bundle, with the relay in front', async () => {
    const { server } = await present();
    const title = async (url = '') => /<title>(.*)<\/title>/.exec((await ask(url)).body)?.[1];

    expect(await title(server.stageUrl)).toBe('stage');
    expect(await title(server.audienceUrl)).toBe('phone');
    // The phones have nothing to do with the speaker view, also when their bundle has one
    expect((await ask(server.audienceUrl ?? '')).body).not.toContain('data-speaker');
    expect((await ask(server.speakerUrl ?? '')).body).toContain('data-speaker');
    expect((await ask(server.audienceUrl ?? '')).body).toMatch(
      /<head>\n<script src="\/[a-z0-9]{8}\/__eligian\/relay\.js" data-role="audience"/
    );
    const join = await ask(server.joinUrl ?? '');
    expect(join.body).toContain(server.audienceUrl);
    expect(join.body).not.toContain(server.speakerUrl);
  });

  it('give the network nothing but the bundle for the phones', async () => {
    const { server } = await present();
    const url = server.audienceUrl ?? '';
    const { pathname, origin } = new URL(url);
    const status = async (path: string) => (await ask(url, { path })).status;

    expect(await status(`${pathname}bundle.js`)).toBe(200);
    expect(await status(`${pathname}assets/film.mp4`)).toBe(200);
    expect(await status(pathname.slice(0, -1))).toBe(308);
    for (const path of [
      '/',
      '/join',
      '/index.html',
      '/aaaaaaaa/',
      `${pathname}speaker.html`,
      `${pathname}messages.json`,
      `${pathname}bundle.js.map`,
      `${pathname}assets/`,
      `${pathname}assets/../../main.eligian`,
      `${pathname}assets/..%2f..%2fmain.eligian`,
      `${pathname}assets/%2e%2e/%2e%2e/main.eligian`,
      `${pathname}assets/..%2fmessages.json`,
      `${pathname}assets/..%5cmessages.json`,
      `${pathname}assets/..%252fmessages.json`,
      `${pathname}assets/film.mp4%00`,
      `${pathname}assets/../messages.json`,
    ]) {
      expect([path, await status(path)]).toEqual([path, 404]);
    }
    expect(await status('/%zz')).toBe(400);
    expect((await ask(`${origin}/`, { method: 'POST' })).status).toBe(404);
  });

  it('give a part of a file, for a video on a phone', async () => {
    const { server } = await present();
    const film = `${server.audienceUrl}assets/film.mp4`;
    const part = await ask(film, { headers: { range: 'bytes=2-4' } });

    expect([part.status, part.body, part.headers['content-range']]).toEqual([
      206,
      '234',
      'bytes 2-4/10',
    ]);
    expect((await ask(film)).body).toBe('0123456789');
  });

  it('give the speaker view only at its own address', async () => {
    const { server } = await present();
    expect((await ask(server.speakerUrl ?? '')).status).toBe(200);
    expect((await ask(`${server.speakerUrl}bundle.js`)).status).toBe(404);
    expect((await present(false)).server.speakerUrl).toBeUndefined();
  });

  it('give the stage to this computer only, under its own name', async () => {
    const { server } = await present();
    const { status } = await ask(server.stageUrl, { headers: { host: 'evil.example' } });
    expect(status).toBe(403);
  });

  it('pass messages on, with the same sender for every page of one phone', async () => {
    const { server, log } = await present();
    const url = server.audienceUrl ?? '';
    const [one, two] = [await cookieOf(url), await cookieOf(url)];
    const stage = await openPage(server.stageUrl);
    const phones = [await openPage(url, one), await openPage(url, one), await openPage(url, two)];

    expect((await stage.send('question', 1)).status).toBe(204);
    for (const phone of phones) expect((await phone.send('vote', 'A')).status).toBe(204);

    await vi.waitFor(() => expect(stage.heard()).toHaveLength(3));
    const [first, reloaded, other] = stage.heard().map(({ from }) => from);
    expect(first).toMatch(/^[0-9a-f]{16}$/);
    expect(reloaded).toBe(first);
    expect(other).not.toBe(first);
    expect(one).not.toContain(first);
    for (const phone of phones) {
      await vi.waitFor(() => expect(phone.heard()).toMatchObject([{ name: 'question' }]));
    }
    expect(server.phones()).toBe(2);

    const refused = await phones[0].send('question', 2);
    expect([refused.status, refused.body]).toEqual([403, "'question': it is not declared here"]);
    await phones[1].send('question', 3);
    expect(log).toEqual([
      "a message of a phone is not passed on: 'question': it is not declared here",
    ]);
  });

  it('refuse what is not from one of their pages', async () => {
    const { server } = await present();
    const url = server.audienceUrl ?? '';
    const cookie = await cookieOf(url);
    const { origin } = new URL(url);
    const vote = JSON.stringify({
      line: 'messages',
      data: { eligius: 1, kind: 'message', name: 'vote', args: ['A'] },
    });
    const post = async (headers: http.OutgoingHttpHeaders, body = vote, page = 'p') =>
      (await ask(`${url}__eligian/messages?page=${page}`, { method: 'POST', headers, body }))
        .status;

    expect(await post({ cookie, origin })).toBe(204);
    expect(await post({ cookie, origin: 'http://evil.example' })).toBe(403);
    expect(await post({ cookie })).toBe(403);
    expect(await post({ origin })).toBe(403);
    expect(await post({ cookie: 'eligian_phone=me', origin })).toBe(403);
    expect(await post({ cookie, origin }, vote, 'a%20b')).toBe(403);
    expect(await post({ cookie, origin }, 'null')).toBe(400);
    expect(await post({ cookie, origin }, '{')).toBe(400);
    expect(await post({ cookie, origin }, `"${'x'.repeat(20_000)}"`)).toBe(413);
  });

  it('stop a phone that sends too much', async () => {
    const { server, log } = await present();
    const url = server.audienceUrl ?? '';
    const phone = await openPage(url, await cookieOf(url));
    const answers = await Promise.all(Array.from({ length: 40 }, () => phone.send('vote', 'A')));
    const passed = answers.filter(({ status }) => status === 204).length;

    expect(passed).toBeGreaterThanOrEqual(10);
    expect(passed).toBeLessThan(20);
    expect(log).toEqual(['a phone sends too many messages: some of them are not passed on']);
  });

  it('take a sixth connection of one phone for a mistake', async () => {
    const { server } = await present();
    const url = server.audienceUrl ?? '';
    const cookie = await cookieOf(url);
    for (let i = 0; i < 5; i++) await openPage(url, cookie);
    await expect(openPage(url, cookie)).rejects.toThrow('503');
  });

  it('bring the votes of 100 phones to the stage, and the question to all of them', async () => {
    const { server } = await present();
    const url = server.audienceUrl ?? '';
    const stage = await openPage(server.stageUrl);
    const phones = await Promise.all(
      Array.from({ length: 100 }, async () => openPage(url, await cookieOf(url)))
    );

    await stage.send('question', 1);
    await Promise.all(phones.map(phone => phone.send('vote', 'A')));

    await vi.waitFor(() => expect(stage.heard()).toHaveLength(100), 10_000);
    expect(new Set(stage.heard().map(({ from }) => from)).size).toBe(100);
    await vi.waitFor(
      () => expect(phones.filter(phone => phone.heard().length === 1)).toHaveLength(100),
      10_000
    );
  });

  it.each([
    ['another channel', { ...MESSAGES, channel: 'other' }, 'on different channels: "quiz" and'],
    ['no messages', undefined, 'has no messages'],
  ])('say so before anything starts: %s', async (_, messages, text) => {
    const stage = await readBundle(bundle('stage', MESSAGES));
    const audience = await readBundle(bundle('phone', messages));
    const options = { port: 0, host: '127.0.0.1' };
    await expect(startPresentServer({ ...options, stage, audience })).rejects.toThrow(text);
    await expect(startPresentServer({ ...options, stage, speaker: true })).rejects.toThrow(
      'has no speaker view'
    );
  });

  it('take only a bundle', async () => {
    await expect(readBundle('talk.eligian')).rejects.toThrow('eligian talk.eligian --bundle');
  });
});

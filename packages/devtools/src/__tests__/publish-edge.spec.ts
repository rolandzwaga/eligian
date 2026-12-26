// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { checkKey, type EdgeStore, publish } from '../../scripts/publish-edge.js';

/** An Edge Add-ons that answers as its reference says. */
describe('publish to Edge Add-ons', () => {
  let server: Server;
  let store: EdgeStore;
  let requests: string[];
  /** The answers about the submission, one per question */
  let submission: object[];
  let upload: object;

  beforeEach(async () => {
    requests = [];
    upload = { status: 'Succeeded', errorCode: '' };
    submission = [{ status: 'InProgress', errorCode: null }, { status: 'Succeeded' }];
    server = createServer((request, response) => {
      const chunks: Buffer[] = [];
      request.on('data', chunk => chunks.push(chunk));
      request.on('end', () => {
        const path = request.url!.replace('/v1/products/product/submissions', '');
        const { authorization, 'x-clientid': client, 'content-type': type } = request.headers;
        requests.push(`${request.method} ${path} ${type ?? ''} ${Buffer.concat(chunks)}`.trim());
        const json = (body: object) => response.end(JSON.stringify(body));
        if (authorization !== 'ApiKey key' || client !== 'client') {
          response.writeHead(403).end();
        } else if (request.method === 'POST') {
          const operation = path === '' ? 'submission-1' : 'upload-1';
          response.writeHead(202, { Location: operation }).end();
        } else if (path === '/draft/package/operations/upload-1') {
          json(upload);
        } else if (path === '/operations/submission-1') {
          json(submission.shift()!);
        } else {
          response.writeHead(404).end();
        }
      });
    });
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address() as AddressInfo;
    store = {
      productId: 'product',
      clientId: 'client',
      apiKey: 'key',
      api: `http://127.0.0.1:${port}`,
      pollMs: 1,
      timeoutMs: 2000,
    };
  });
  afterEach(() => new Promise(resolve => server.close(resolve)));

  const zip = new TextEncoder().encode('zip');

  test('uploads, submits, and waits until Edge accepted it', async () => {
    await publish(store, zip, 'notes');
    expect(requests).toEqual([
      'POST /draft/package application/zip zip',
      'GET /draft/package/operations/upload-1',
      'POST  text/plain notes',
      'GET /operations/submission-1',
      'GET /operations/submission-1',
    ]);
  });

  test('a version in review is a failure that says what to do', async () => {
    submission = [{ status: 'Failed', errorCode: 'InProgressSubmission', message: 'Refused.' }];
    await expect(publish(store, zip, '')).rejects.toThrow(
      /InProgressSubmission\nRefused\.\nAnother version is in review/
    );
  });

  test('a package that Edge refuses is not submitted', async () => {
    upload = { status: 'Failed', errorCode: 'x', errors: [{ message: 'No icon' }] };
    await expect(publish(store, zip, '')).rejects.toThrow('No icon');
    expect(requests).toHaveLength(2);
  });

  test('no answer in time is a failure', async () => {
    submission = Array.from({ length: 1000 }, () => ({ status: 'InProgress' }));
    await expect(publish({ ...store, timeoutMs: 30 }, zip, '')).rejects.toThrow('no answer');
  });

  test('the dry run looks at the key and sends nothing', async () => {
    await checkKey(store);
    await expect(checkKey({ ...store, apiKey: 'old' })).rejects.toThrow('refuses the API key');
    expect(requests.every(request => request.startsWith('GET /operations/0000'))).toBe(true);
  });
});

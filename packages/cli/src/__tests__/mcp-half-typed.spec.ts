/**
 * An agent asks about a program while it writes it: `eligian_project` and `eligian_operations`
 * answer, or say what is wrong, whatever token is not there yet.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { type InMemoryServer, startInMemoryServer } from './mcp-test-client.js';

const PROGRAM = `layout "./layout.html"
extensions "./host.ts" { operation go(a: string, b?: number) controller Box(count: number) function price renderer Globe }
action show(selector: string, step: number) [ selectElement(selector) go("a", 1) ]
timeline "main" in "#app" using video from "./a.mp4" { route "one" at 0s at 0s..1s show("#app", 1) }
`;

const DOCS = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '__fixtures__',
  'mcp',
  'docs-mini'
);

let directory: string;
let server: InMemoryServer;
beforeAll(async () => {
  directory = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'eligian-half-typed-')));
  fs.writeFileSync(path.join(directory, 'layout.html'), '<div id="app"></div>');
  server = await startInMemoryServer({ cwd: directory, docsRoot: DOCS });
});
afterAll(async () => {
  await server.close();
  fs.rmSync(directory, { recursive: true, force: true });
});

it('eligian_project and eligian_operations answer without any one token of a program', async () => {
  const file = path.join(directory, 'main.eligian');
  const opaque: Record<string, string> = {};
  for (const { 0: token, index } of PROGRAM.matchAll(/"[^"]*"|\w+|\S/g)) {
    fs.writeFileSync(file, PROGRAM.slice(0, index) + PROGRAM.slice(index + token.length));
    for (const [tool, args] of [
      ['eligian_project', { path: 'main.eligian', response_format: 'detailed' }],
      ['eligian_operations', { path: 'main.eligian' }],
      ['eligian_operations', { path: 'main.eligian', kind: 'controller' }],
    ] as const) {
      const text = await server
        .callTool(tool, args)
        .then(({ payload, isError }) => (isError ? JSON.stringify(payload) : ''), String);
      if (text) opaque[text] ??= `${tool} without ${token} at ${index}`;
    }
  }
  expect(opaque).toEqual({});
}, 60_000);

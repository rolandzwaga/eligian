/**
 * What the specs of the brief and of the MCP tools share: a served project, and the shape of a
 * failed call. Apart from `mcp-test-client.ts`, which the soak test uses too.
 */
import { expect } from 'vitest';
import type { ServerOptions } from '../mcp/server.js';
import {
  type ElicitAnswer,
  type ElicitRequest,
  type InMemoryServer,
  startInMemoryServer,
  type ToolCallResult,
} from './mcp-test-client.js';

/** The client's dialog accepts: its one boolean field (`confirmed`, `approved`) is `true`. */
export const acceptDialog = (request: ElicitRequest): ElicitAnswer => {
  const schema = request.requestedSchema as { readonly properties: Record<string, unknown> };
  const [field] = Object.keys(schema.properties);
  return { action: 'accept', content: { [field]: true } };
};

const servers: InMemoryServer[] = [];

/**
 * A server whose client announces elicitation and accepts every dialog, or answers it with
 * `onElicit`; null: a client without elicitation. See `closeServers`.
 */
export async function serveProject(
  options: ServerOptions,
  onElicit: ((request: ElicitRequest) => ElicitAnswer) | null = acceptDialog
): Promise<InMemoryServer> {
  const server = await startInMemoryServer(
    options,
    onElicit ? { elicitation: true, onElicit } : {}
  );
  servers.push(server);
  return server;
}

/** For the `afterAll` of a spec, before it removes the directories. */
export async function closeServers(): Promise<void> {
  for (const server of servers.splice(0)) await server.close();
}

/** `eligian_brief` on `directory`; a tool failure throws. */
export async function callBrief(
  server: InMemoryServer,
  directory: string,
  args: Readonly<Record<string, unknown>>
): Promise<any> {
  const result = await server.callTool('eligian_brief', { directory, ...args });
  if (result.isError) throw new Error(`eligian_brief failed: ${JSON.stringify(result.payload)}`);
  return result.payload;
}

/** `eligian_brief` on the server that runs now; `ok` is for a call that has to succeed. */
export const briefCalls = (current: () => InMemoryServer | undefined) => {
  const running = (): InMemoryServer => {
    const server = current();
    if (server === undefined) throw new Error('no server');
    return server;
  };
  const call = (args: Record<string, unknown>) => running().callTool('eligian_brief', args);
  const ok = async (args: Record<string, unknown>) => {
    const result = await call(args);
    expect(result.isError, JSON.stringify(result.payload)).toBe(false);
    return result.payload;
  };
  return { running, call, ok };
};

/** A declared failure on the wire (FR-005, FR-006): its `error`, after the shape checks. */
export const expectFailure = (result: ToolCallResult, kind: string) => {
  const raw = result.raw as { content: { type: string; text: string }[] };
  const { text } = raw.content[0];
  expect(result.isError).toBe(true);
  expect(text.startsWith('{"header":')).toBe(true);
  expect(JSON.parse(text).error.kind).toBe(kind);
  expect(raw).not.toHaveProperty('structuredContent');
  return result.payload.error as { kind: string; message: string; path?: string };
};

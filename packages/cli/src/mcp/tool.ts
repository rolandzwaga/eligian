/** What the tools of the server have in common. */
// @effect-diagnostics unstableApiUsage:off
import type { Schema } from 'effect';
import { ToolFailure } from './errors.js';
import type { EffectAi } from './paths.js';

/** The first line of every answer: which versions answered, for which tool, about what. */
export const headerOf = (
  context: { readonly versions: { readonly compiler: string; readonly eligius: string } },
  tool: string,
  resolvedPath: string | undefined
): string =>
  `eligian ${context.versions.compiler} · eligius ${context.versions.eligius} · ${tool} · ${resolvedPath ?? '-'}`;

/** A tool, with the one way to fail that they all have. */
export const defineTool = <
  const Name extends string,
  Parameters extends Schema.Top,
  Success extends Schema.Top,
>(
  ai: EffectAi,
  name: Name,
  spec: {
    readonly description: string;
    readonly parameters: Parameters;
    readonly success: Success;
  }
) => ai.Tool.make(name, { ...spec, failure: ToolFailure });

/** For a tool whose answers can be larger than a client takes by default. */
export const LARGE_ANSWER = { 'anthropic/maxResultSizeChars': 200000 } as const;

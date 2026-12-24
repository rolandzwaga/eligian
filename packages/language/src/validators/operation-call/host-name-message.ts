import { findSimilar } from '../../compiler/utils/string-similarity.js';

/** The host declarations an operation or controller names by a string. */
export type NamedHostKind = 'renderer' | 'choreography';

/**
 * The message of `unknown-renderer` (spec 060 FR-005, FR-027) and
 * `unknown-choreography`: names the literal (or says it is empty), lists the
 * declared names or shows the declaration to add, and suggests similar
 * declared names. `where` locates a library use.
 */
export function unknownHostNameMessage(
  kind: NamedHostKind,
  name: string,
  declared: readonly string[],
  modulePath: string | undefined,
  where = ''
): string {
  const subject =
    name === '' ? `The ${kind} name${where} is empty` : `Unknown ${kind} '${name}'${where}`;
  const declaration = `extensions "${modulePath ?? './host.ts'}" { ${kind} ${name === '' ? 'Name' : name} }`;
  const known =
    declared.length > 0
      ? `the extensions import declares ${declared.map(d => `'${d}'`).join(', ')}`
      : `no ${kind} is declared; declare it in the extensions import (${declaration})`;
  const suggestions = name === '' ? [] : findSimilar(name, declared);
  const didYouMean = suggestions.length > 0 ? ` Did you mean: ${suggestions.join(', ')}?` : '';
  return `${subject}: ${known}.${didYouMean}`;
}

/** `node:crypto` for the language server in a browser: the ids of stylesheets are a SHA-256 */
import { sha256 } from '@noble/hashes/sha2.js';
import { Buffer } from 'buffer';

export function createHash(algorithm: string) {
  if (algorithm !== 'sha256') throw new Error(`The playground has no hash '${algorithm}'`);
  const hash = sha256.create();
  return {
    update: (text: string) => void hash.update(new TextEncoder().encode(text)),
    digest: (encoding: 'hex') => Buffer.from(hash.digest()).toString(encoding),
  };
}

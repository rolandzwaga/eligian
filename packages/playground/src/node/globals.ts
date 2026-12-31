/** Node's globals that the language server and its libraries use; esbuild puts them in (`inject`) */
export { Buffer } from 'buffer';

export const process = { env: {}, platform: 'linux', cwd: () => '/' };

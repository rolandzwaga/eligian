/** `node:url` for the language server in a browser; its files have POSIX paths */
export const fileURLToPath = (url: string | URL): string =>
  decodeURIComponent(new URL(url).pathname);

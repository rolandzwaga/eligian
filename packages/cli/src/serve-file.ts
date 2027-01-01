/**
 * A file over HTTP with range requests, so that a video can seek: for `eligian dev`, `present` and
 * `render`.
 */
import * as fs from 'node:fs/promises';
import type * as http from 'node:http';
import * as path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { fileType } from '@eligian/shared-utils';

/** The text types; the others are in the table of shared-utils */
export const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.map': 'application/json',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.vtt': 'text/vtt; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export const contentType = (file: string): string =>
  MIME[path.extname(file).toLowerCase()] ?? fileType(file)?.mime ?? 'application/octet-stream';

/** The path of an address, decoded; nothing when it cannot be decoded (the answer is 400). */
export function decodedPath({ pathname }: URL): string | undefined {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
}

/** The file that a decoded path names, or nothing when it is not below `directory`. */
export function fileBelow(directory: string, pathname: string): string | undefined {
  const file = path.resolve(directory, `.${path.sep}${pathname}`);
  const below = path.relative(directory, file);
  const outside = below === '..' || below.startsWith(`..${path.sep}`) || path.isAbsolute(below);
  return outside || below === '' || pathname.includes('\0') ? undefined : file;
}

export async function serveFile(
  file: string,
  request: http.IncomingMessage,
  response: http.ServerResponse
): Promise<void> {
  const stat = await fs.stat(file).catch(() => undefined);
  if (!stat?.isFile()) {
    response.writeHead(404, { 'Content-Type': MIME['.txt'] }).end('Not found');
    return;
  }
  const type = contentType(file);
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.range ?? '');
  const handle = await fs.open(file);
  try {
    if (range && (range[1] || range[2])) {
      const start = range[1] ? Number(range[1]) : Math.max(0, stat.size - Number(range[2]));
      const end = range[1] && range[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1;
      if (start > end || start >= stat.size) {
        response.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end();
        return;
      }
      response.writeHead(206, {
        'Content-Type': type,
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': end - start + 1,
        'Cache-Control': 'no-store',
      });
      await send(handle.createReadStream({ start, end, autoClose: false }), response);
      return;
    }
    response.writeHead(200, {
      'Content-Type': type,
      'Accept-Ranges': 'bytes',
      'Content-Length': stat.size,
      'Cache-Control': 'no-store',
    });
    await send(handle.createReadStream({ autoClose: false }), response);
  } finally {
    await handle.close();
  }
}

/** A piece at a time: a room full of phones may ask for the same video. */
async function send(file: NodeJS.ReadableStream, response: http.ServerResponse): Promise<void> {
  try {
    await pipeline(file, response);
  } catch (error) {
    // Who asked has gone, or has heard enough of a video
    if ((error as NodeJS.ErrnoException).code !== 'ERR_STREAM_PREMATURE_CLOSE') throw error;
  }
}

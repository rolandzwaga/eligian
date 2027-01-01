/**
 * Makes a compiled program ready for the frame, which has no files: what is in memory goes along as
 * a data URI, and the media of an example get their address on the website.
 */
import { posix } from 'node:path';
import { mapConfigFiles, rewriteCssAddresses } from '@eligian/language';
import { fileType, isLocalAddress, resolvePath, splitAddress } from '@eligian/shared-utils';
import { bytesOf, isFile } from './node/files.js';
import type { Compiled } from './protocol.js';

const asData = (mime: string, text: Uint8Array | string) =>
  `data:${mime};base64,${Buffer.from(text as string).toString('base64')}`;

/** Text that the page can change; a picture, sound or film stays on the website */
const isMedia = (path: string) => {
  const kind = fileType(path)?.kind;
  return kind !== undefined && kind !== 'captions';
};

function addressFor(address: string, directory: string, media: string): string | undefined {
  const { file, suffix } = splitAddress(address);
  const path = resolvePath(file, directory);
  // Of an example the worker has only the names of the media, and of your own pictures the content
  const isHere = isFile(path) && bytesOf(path).length > 0;
  if (isMedia(path) && !isHere) return `${media}${path}${suffix}`;
  // Captions load only from the origin of the page, which a data URI has
  return isFile(path) ? asData(fileType(path)?.mime ?? 'text/plain', bytesOf(path)) : undefined;
}

/** A stylesheet with everything it imports; `importers` stops two that import each other */
function stylesheet(path: string, media: string, importers: readonly string[] = []): string {
  const directory = posix.dirname(path);
  return rewriteCssAddresses(bytesOf(path).toString('utf8'), address => {
    if (!isLocalAddress(address)) return undefined;
    const target = resolvePath(splitAddress(address).file, directory);
    if (!target.endsWith('.css')) return addressFor(address, directory, media);
    const above = [...importers, path];
    return isFile(target) && !above.includes(target)
      ? asData('text/css', stylesheet(target, media, above))
      : asData('text/css', '');
  });
}

/** @param media the address of the folder with the media: a file has its own path below it */
export function forPage(compiled: Compiled, program: string, media: string) {
  const directory = posix.dirname(program);
  return {
    compiled: {
      ...compiled,
      config: mapConfigFiles(compiled.config, address => addressFor(address, directory, media)),
    },
    css: (compiled.config.cssFiles ?? [])
      .map(file => resolvePath(file, directory))
      .filter(isFile)
      .map(file => stylesheet(file, media)),
  };
}

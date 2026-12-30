/**
 * What a file is, by its extension: the one table of the compiler, the bundler, `eligian dev`,
 * `eligian render` and the preview.
 */

export type FileKind = 'image' | 'video' | 'audio' | 'stream' | 'captions' | 'font';

export interface FileType {
  readonly kind: FileKind;
  readonly mime: string;
}

const kindOf = (kind: FileKind, mimes: Readonly<Record<string, string>>): [string, FileType][] =>
  Object.entries(mimes).map(([extension, mime]) => [extension, { kind, mime }]);

const FILE_TYPES: ReadonlyMap<string, FileType> = new Map([
  ...kindOf('image', {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    webp: 'image/webp',
    avif: 'image/avif',
    ico: 'image/x-icon',
    bmp: 'image/bmp',
  }),
  ...kindOf('video', {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    ogv: 'video/ogg',
    mov: 'video/quicktime',
    avi: 'video/x-msvideo',
    mkv: 'video/x-matroska',
  }),
  ...kindOf('audio', {
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    oga: 'audio/ogg',
    ogg: 'audio/ogg',
    flac: 'audio/flac',
  }),
  // The list of the parts of a video, which a player loads one by one
  ...kindOf('stream', { m3u8: 'application/x-mpegURL', mpd: 'application/dash+xml' }),
  ...kindOf('captions', { vtt: 'text/vtt' }),
  ...kindOf('font', {
    woff: 'font/woff',
    woff2: 'font/woff2',
    ttf: 'font/ttf',
    otf: 'font/otf',
    eot: 'application/vnd.ms-fontobject',
  }),
]);

/** The extension of a path or address, in lower case and without the dot; `''` without one. */
export const extensionOf = (file: string): string =>
  /\.([a-z0-9]+)(?=[?#]|$)/i.exec(file)?.[1].toLowerCase() ?? '';

/**
 * The type of the file at a path or address. An `.ogg` can be sound or video: it is sound, unless
 * the caller knows that it plays as a video.
 */
export function fileType(file: string, playsAs?: 'audio' | 'video'): FileType | undefined {
  const extension = extensionOf(file);
  return extension === 'ogg' && playsAs === 'video'
    ? FILE_TYPES.get('ogv')
    : FILE_TYPES.get(extension);
}

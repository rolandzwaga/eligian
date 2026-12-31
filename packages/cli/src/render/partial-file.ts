/** The file that `eligian render` writes a video in until it is complete, beside the video. */

/** `race.mp4` → `race.mp4.4711.part` */
export const partialFile = (video: string): string => `${video}.${process.pid}.part`;

/** The video that a partial file, of any process, becomes; undefined for another file. */
export const videoOfPartial = (file: string): string | undefined =>
  /^(.+\.mp4)\.\d+\.part$/i.exec(file)?.[1];

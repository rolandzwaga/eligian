// The examples for the playground under /play/ (packages/playground), for build.mjs and its tests.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** The playground has neither a bundler for a host module, nor room for a second program */
const canRun = ({ phone }, program) => !phone && !/^\s*extensions\s/m.test(program);

const TEXT = /\.(eligian|html|css|json|vtt)$/;
const MEDIA = /\.(svg|png|jpe?g|webp|mp4|webm|mp3|ogg)$/;

/**
 * The examples that run in the playground, each as what `packages/playground/src/page/project.ts`
 * calls a project. The paths are relative to the folder of the examples.
 *
 * @param examples the list of examples.mjs
 * @param folder the folder with the examples
 */
export function playgroundProjects(examples, folder) {
  const read = file => readFileSync(path.join(folder, file), 'utf8').replaceAll('\r\n', '\n');
  const mediaIn = directory =>
    readdirSync(path.join(folder, directory))
      .filter(name => MEDIA.test(name))
      .map(name => `${directory}/${name}`);
  return examples
    .filter(example => canRun(example, read(example.file)))
    .map(({ id, name, file, files }) => {
      const directory = path.posix.dirname(file);
      const paths = [file, ...files.map(other => path.posix.join(directory, other))].filter(other => TEXT.test(other));
      return {
        id,
        name,
        program: file,
        files: Object.fromEntries(paths.map(other => [other, read(other)])),
        media: [...mediaIn(directory), ...mediaIn('cast')],
      };
    });
}

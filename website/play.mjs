// The examples for the playground under /play/ (packages/playground), for build.mjs and its tests.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

/** Not on the website because of its licence: a program that uses it cannot run in the playground */
const usesGsap = files => Object.values(files).some(text => /\bfrom ['"]gsap/.test(text));

/** A stylesheet that is not there gives no error in the playground: only a presentation that looks wrong */
function checkImports(id, files) {
  for (const [file, text] of Object.entries(files)) {
    if (!file.endsWith('.css')) continue;
    for (const [, address] of text.matchAll(/@import\s+(?:url\()?["']?(\.[^"')]+)/g)) {
      const target = path.posix.join(path.posix.dirname(file), address);
      if (!(target in files)) throw new Error(`examples.mjs: ${target}, which ${file} imports, is not in the files of "${id}"`);
    }
  }
}

const TEXT = /\.(eligian|html|css|json|vtt|ts|js|frag|vert|glsl)$/;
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
    .map(({ id, name, file, files, phone }) => {
      const directory = path.posix.dirname(file);
      const paths = [file, ...files.map(other => path.posix.join(directory, other))].filter(other => TEXT.test(other));
      return {
        id,
        name,
        program: file,
        ...(phone ? { second: phone } : {}),
        files: Object.fromEntries(paths.map(other => [other, read(other)])),
        media: [...mediaIn(directory), ...mediaIn('cast')],
      };
    })
    .filter(({ id, files }) => {
      checkImports(id, files);
      return !usesGsap(files);
    });
}

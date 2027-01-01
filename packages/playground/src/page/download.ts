/** The program as a project of its own: a zip with its files, its media and what npm needs */
import { GSAP_OPERATIONS } from '@eligian/shared-utils/gsap';
import { strToU8, zipSync } from 'fflate';
import { packageJson, packageNameFor } from '../../../language/src/starters/starters.js';
import type { Pictures } from './pictures.js';
import type { Project } from './project.js';

/** @param programs the first is the one that the scripts of package.json check and build */
const readme = (name: string, programs: readonly string[]) => `# ${name}

An [Eligian](https://eligian.dev) presentation, from the playground. The second command plays it, and
shows every change that you make.

\`\`\`
npm install     # once
npx eligian dev ${programs.join(' ')}
npm run build   # a web page of ${programs[0]}
\`\`\`
`;

const GSAP_IN_SOURCE = new RegExp(`\\bfrom ['"]gsap|\\b(${GSAP_OPERATIONS.join('|')})\\(`);

/** @param media the address of the folder with the media */
export async function zipOf(
  { name, program, second, files, media }: Project,
  pictures: Pictures,
  mediaFolder: string
): Promise<{ readonly fileName: string; readonly bytes: Uint8Array<ArrayBuffer> }> {
  const packageName = packageNameFor(name);
  // Eligius uses them, but does not bring them
  const uses = (pattern: RegExp) => Object.values(files).some(text => pattern.test(text));
  const packages = {
    ...(uses(/LottieController/) ? { 'lottie-web': '^5.13.0' } : {}),
    ...(uses(GSAP_IN_SOURCE) ? { gsap: '^3.15.0' } : {}),
  };
  const loaded = await Promise.all(
    media.map(async path => {
      const response = await fetch(`${mediaFolder}/${path}`);
      if (!response.ok) throw new Error(`${path} could not be loaded`);
      return [path, new Uint8Array(await response.arrayBuffer())] as const;
    })
  );
  const bytes = zipSync({
    'package.json': strToU8(packageJson(packageName, program, packages)),
    'README.md': strToU8(readme(name, [program, ...(second ? [second] : [])])),
    ...Object.fromEntries(Object.entries(files).map(([path, text]) => [path, strToU8(text)])),
    ...Object.fromEntries(loaded),
    ...pictures,
  });
  return { fileName: `${packageName}.zip`, bytes };
}

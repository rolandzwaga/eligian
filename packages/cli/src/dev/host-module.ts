/**
 * Loading a program's host module (audit idea #24) in Node, for `eligian
 * smoke`: bundled with esbuild into a temporary ES module (TypeScript and its
 * npm imports included), imported, and turned into Eligius resource
 * registrations (operations, controllers, functions, renderers and
 * choreographies) with only the declared names, and its engine `setup`.
 */
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { HostModule } from '@eligian/language';
import {
  type HostModuleExports,
  type PickedHostModule,
  pickHostModule,
} from '@eligian/shared-utils';
import type { IEligiusEngine, IEventbus } from 'eligius';
import type { Plugin } from 'esbuild';
import { HOST_BUILD_OPTIONS, hostNodePaths } from '../bundler/host-build-options.js';

/** What a host module's `setup` gets, for every engine and before its `init()`. */
export interface HostSetupContext {
  readonly engine: IEligiusEngine;
  readonly eventbus: IEventbus;
}

export interface LoadedHostModule extends PickedHostModule<(context: HostSetupContext) => void> {
  /** Whether its code asks for reduced motion (`services.prefersReducedMotion()`, `reducedMotion`) */
  readonly asksForMotion?: boolean;
}

/**
 * `gsap` and its plugins stay outside the temporary bundle and are imported from the project, where
 * Eligius finds its own `gsap` too (`useProjectGsap`): a plugin the host module registers must
 * reach the copy a choreography gets.
 */
const PROJECT_GSAP: Plugin = {
  name: 'project-gsap',
  setup(build) {
    build.onResolve(
      { filter: /^gsap(\/|$)/ },
      async ({ path: name, kind, resolveDir, pluginData }) => {
        if (pluginData === PROJECT_GSAP) return undefined;
        const found = await build.resolve(name, { kind, resolveDir, pluginData: PROJECT_GSAP });
        if (found.errors.length > 0) return { errors: found.errors };
        return { path: pathToFileURL(found.path).href, external: true };
      }
    );
  },
};

/** Bundle and import the host module; the declared names that it does not export are reported. */
export async function loadHostModule(host: HostModule): Promise<LoadedHostModule> {
  const outfile = path.join(
    os.tmpdir(),
    `eligian-host-${createHash('sha1').update(host.path).digest('hex').slice(0, 12)}-${Date.now()}.mjs`
  );
  const esbuild = await import('esbuild');
  await esbuild.build({
    entryPoints: [host.path],
    ...HOST_BUILD_OPTIONS,
    nodePaths: await hostNodePaths(path.dirname(host.path)),
    outfile,
    plugins: [PROJECT_GSAP],
  });
  try {
    const module = (await import(pathToFileURL(outfile).href)) as HostModuleExports;
    const asksForMotion = (await fs.readFile(outfile, 'utf8')).includes('educedMotion');
    return { ...pickHostModule(module, host), asksForMotion };
  } finally {
    await fs.rm(outfile, { force: true });
  }
}

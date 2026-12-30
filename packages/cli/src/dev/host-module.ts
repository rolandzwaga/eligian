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
import type { IEligiusEngine, IEventbus } from 'eligius';
import type { Plugin } from 'esbuild';

export interface HostRegistrations {
  operations: Record<string, never>;
  controllers: Record<string, never>;
  functions: Record<string, never>;
  /** Spec 060 phase 3: host renderers, by the names a CanvasController's `renderer` uses */
  renderers: Record<string, never>;
  /** Eligius 4.7: host choreographies, by the names `runChoreography` uses */
  choreographies: Record<string, never>;
}

/** What a host module's `setup` gets, for every engine and before its `init()`. */
export interface HostSetupContext {
  readonly engine: IEligiusEngine;
  readonly eventbus: IEventbus;
}

type HostModuleExports = Record<string, Record<string, never> | undefined>;

export interface LoadedHostModule {
  readonly registrations: HostRegistrations;
  /** The declared names (and `setup`) the module does not export */
  readonly missing: string[];
  /** The module's `setup`, when it is declared and exported */
  readonly setup?: (context: HostSetupContext) => void;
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
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'ES2022',
    outfile,
    plugins: [PROJECT_GSAP],
    logLevel: 'silent',
  });
  try {
    const module = (await import(pathToFileURL(outfile).href)) as HostModuleExports;
    const asksForMotion = (await fs.readFile(outfile, 'utf8')).includes('educedMotion');
    return { ...registrationsOf(module, host), asksForMotion };
  } finally {
    await fs.rm(outfile, { force: true });
  }
}

/** The declared resources and the `setup` of an imported host module. */
export function registrationsOf(module: HostModuleExports, host: HostModule): LoadedHostModule {
  const missing: string[] = [];
  const pick = (kind: keyof HostRegistrations, names: readonly string[]) => {
    const picked: Record<string, never> = {};
    for (const name of names) {
      const value = module[kind]?.[name];
      if (value === undefined) missing.push(`${kind}.${name}`);
      else picked[name] = value;
    }
    return picked;
  };
  const registrations = {
    operations: pick('operations', host.operations),
    controllers: pick('controllers', host.controllers),
    functions: pick('functions', host.functions),
    renderers: pick('renderers', host.renderers),
    choreographies: pick('choreographies', host.choreographies),
  };
  const setup = host.setup ? (module.setup as unknown) : undefined;
  if (host.setup && typeof setup !== 'function') missing.push('setup');
  return {
    registrations,
    missing,
    ...(typeof setup === 'function' ? { setup: setup as LoadedHostModule['setup'] } : {}),
  };
}

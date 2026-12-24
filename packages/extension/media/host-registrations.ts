/**
 * The preview's resource registrations for a program's host module (audit
 * idea #24). In a trusted workspace the extension bundled the module and sends
 * its URL: it is imported and the declared names (operations, controllers,
 * functions, renderers, choreographies) are registered. In an untrusted
 * workspace (`stub`) the names are registered as stand-ins that do nothing, so
 * the presentation still runs.
 *
 * The bundle also carries the project's own GSAP (Eligius 4.7) when the program
 * animates with it; a program without a host module then has a payload without
 * names.
 */
import type { IEligiusEngine, IEligiusResourceRegistrations, IEventbus } from 'eligius';

export interface HostPayload {
  /** The import path as written (for messages) */
  readonly path: string;
  /** The bundled module (a webview URI); absent for stubs */
  readonly url?: string;
  /** Untrusted workspace: register stand-ins */
  readonly stub?: boolean;
  readonly operations: readonly string[];
  readonly controllers: readonly string[];
  readonly functions: readonly string[];
  readonly renderers: readonly string[];
  readonly choreographies: readonly string[];
  /** The module exports `setup({ engine, eventbus })`, called for every engine before its init() */
  readonly setup: boolean;
}

/** The export of a preview bundle that holds the project's GSAP (host-bundler-worker.ts). */
const GSAP_EXPORT = '__eligianGsap';

export type HostSetup = (context: { engine: IEligiusEngine; eventbus: IEventbus }) => void;

export interface LoadedHost {
  readonly registrations: IEligiusResourceRegistrations;
  readonly setup?: HostSetup;
}

type HostModuleExports = Record<string, Record<string, unknown> | undefined>;

const importModule = (url: string): Promise<HostModuleExports> => import(/* @vite-ignore */ url);

export async function hostRegistrations(
  host: HostPayload | undefined,
  load: (url: string) => Promise<HostModuleExports> = importModule
): Promise<LoadedHost> {
  // What media/gsap-shim.cjs hands to Eligius; a program that stopped using GSAP keeps none
  const page = globalThis as Record<string, unknown>;
  page[GSAP_EXPORT] = undefined;
  if (!host) return { registrations: {} };
  if (host.stub || !host.url) return { registrations: stubRegistrations(host) };
  const module = await load(host.url);
  page[GSAP_EXPORT] = module[GSAP_EXPORT];
  const missing: string[] = [];
  const pick = (
    kind: 'operations' | 'controllers' | 'functions' | 'renderers' | 'choreographies',
    names: readonly string[]
  ) => {
    const picked: Record<string, never> = {};
    for (const name of names) {
      const value = module[kind]?.[name];
      if (value === undefined) missing.push(`${kind}.${name}`);
      else picked[name] = value as never;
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
  if (missing.length > 0) {
    throw new Error(`The extensions module ${host.path} does not export ${missing.join(', ')}`);
  }
  return { registrations, ...(setup ? { setup: setup as HostSetup } : {}) };
}

/**
 * Runs the host module's `setup` for one engine. The preview's eventbus outlives the engine (it
 * is created again on every recompile), unlike the one in a bundle, so what `setup` subscribed
 * is removed when the engine is destroyed.
 */
export function runHostSetup(setup: HostSetup, engine: IEligiusEngine, eventbus: IEventbus): void {
  const removers: Array<() => void> = [];
  const scoped = new Proxy(eventbus, {
    get(target, property) {
      const value = Reflect.get(target, property) as unknown;
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        const result: unknown = value.apply(target, args);
        if (typeof result === 'function') removers.push(result as () => void);
        return result;
      };
    },
  });
  engine.on('destroyed', () => {
    for (const remove of removers.splice(0)) remove();
  });
  setup({ engine, eventbus: scoped });
}

/**
 * Stand-ins for an untrusted workspace: operations pass their data on,
 * controllers and renderers do nothing (a renderer's `'none'` context type
 * creates no drawing context). A choreography is never built, because the
 * project's GSAP is not loaded either.
 */
export function stubRegistrations(host: HostPayload): IEligiusResourceRegistrations {
  const skipped = (name: string) =>
    console.info(
      `[Eligian preview] ${name} from ${host.path} skipped: the workspace is not trusted`
    );
  const operations = Object.fromEntries(
    host.operations.map(name => [
      name,
      (operationData: Record<string, unknown>) => {
        skipped(name);
        return operationData;
      },
    ])
  );
  const controllers = Object.fromEntries(
    host.controllers.map(name => [
      name,
      class {
        name = name;
        init() {}
        attach() {
          skipped(name);
        }
        detach() {}
      },
    ])
  );
  const functions = Object.fromEntries(host.functions.map(name => [name, () => skipped(name)]));
  const renderers = Object.fromEntries(
    host.renderers.map(name => [
      name,
      class {
        contextType = 'none' as const;
        setup() {
          skipped(name);
        }
        render() {}
        dispose() {}
      },
    ])
  );
  const choreographies = Object.fromEntries(
    host.choreographies.map(name => [
      name,
      class {
        build() {
          skipped(name);
        }
      },
    ])
  );
  return {
    operations,
    controllers,
    functions,
    renderers,
    choreographies,
  } as unknown as IEligiusResourceRegistrations;
}

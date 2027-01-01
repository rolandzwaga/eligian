/**
 * What the host module of a program (`extensions "./host.ts"`) registers with Eligius. Used by the
 * compiler, the bundle, smoke, the preview and the playground, so a new kind is one line here.
 */
export const HOST_KINDS = [
  'operations',
  'controllers',
  'functions',
  'renderers',
  'choreographies',
] as const;
export type HostKind = (typeof HOST_KINDS)[number];

/** The names that a program declares, per kind. */
export type HostNames = Readonly<Record<HostKind, readonly string[]>>;

const perKind = <T>(valueOf: (kind: HostKind) => T): Record<HostKind, T> =>
  Object.fromEntries(HOST_KINDS.map(kind => [kind, valueOf(kind)])) as Record<HostKind, T>;

export const NO_HOST_NAMES: HostNames = perKind(() => []);

/** What the module exports: an object per kind, and maybe `setup`. */
export type HostModuleExports = Readonly<Record<string, unknown>>;

export interface PickedHostModule<Setup> {
  /** Only the declared names. `never`, so that they fit what Eligius takes for each kind */
  readonly registrations: Record<HostKind, Record<string, never>>;
  /** What is declared and not exported: `operations.trackEvent`, `setup` */
  readonly missing: readonly string[];
  readonly setup?: Setup;
}

/** Picks what the program declares from the exports of its host module. */
export function pickHostModule<Setup>(
  module: HostModuleExports,
  declared: HostNames & { readonly setup: boolean }
): PickedHostModule<Setup> {
  const exported = (kind: HostKind, name: string): unknown =>
    (module[kind] as Readonly<Record<string, unknown>> | undefined)?.[name];
  const { setup } = module;
  const hasSetup = declared.setup && typeof setup === 'function';
  return {
    registrations: perKind(
      kind =>
        Object.fromEntries(
          declared[kind]
            .map(name => [name, exported(kind, name)] as const)
            .filter(([, value]) => value !== undefined)
        ) as Record<string, never>
    ),
    missing: [
      ...HOST_KINDS.flatMap(kind =>
        declared[kind]
          .filter(name => exported(kind, name) === undefined)
          .map(name => `${kind}.${name}`)
      ),
      ...(declared.setup && !hasSetup ? ['setup'] : []),
    ],
    ...(hasSetup ? { setup: setup as Setup } : {}),
  };
}

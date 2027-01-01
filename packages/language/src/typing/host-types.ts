/**
 * What the TypeScript of a host module says about what it exports (spec 070, phase 6).
 *
 * Reading it takes the TypeScript compiler, which only exists in Node: `setHostTypesReader` brings
 * it (`read-host-types.ts`, in the CLI and the language server). Without one, as in the playground,
 * the declarations in `extensions` are all there is.
 */
import * as path from 'node:path';
import type { LangiumDocument } from 'langium';
import { type ExtensionsImport, isExtensionsImport, isProgram } from '../generated/ast.js';
import type { Field } from './types.js';

type Fields = Readonly<Record<string, Field>>;

/** An operation or a controller. A part that is undefined is not known: it can be anything. */
export interface HostSignatureTypes {
  /** The operation data that it takes, all of it */
  readonly takes?: Fields;
  /** The operation data that it returns, all of it; not for a controller */
  readonly gives?: Fields;
}

/** Per kind what the module exports; a kind that is undefined is not known. */
export interface HostTypes {
  readonly operations?: Readonly<Record<string, HostSignatureTypes>>;
  readonly controllers?: Readonly<Record<string, HostSignatureTypes>>;
  readonly functions?: Readonly<Record<string, HostSignatureTypes>>;
  readonly renderers?: Readonly<Record<string, HostSignatureTypes>>;
  readonly choreographies?: Readonly<Record<string, HostSignatureTypes>>;
  readonly setup: boolean;
}

/**
 * From the extension to the language server: modules may be read from now on (the workspace is
 * trusted), or one of them may have changed.
 */
export const HOST_TYPES_NOTIFICATION = 'eligian/hostTypes';

/** Undefined when the module or its types cannot be read */
export type HostTypesReader = (modulePath: string) => Promise<HostTypes | undefined>;

let reader: HostTypesReader | undefined;

/** From here on the types of host modules are read with `next`; undefined: not at all. */
export function setHostTypesReader(next: HostTypesReader | undefined): void {
  reader = next;
}

const known = new WeakMap<ExtensionsImport, HostTypes>();

/** What the module of `extensions` says about itself, when that was read */
export const hostTypesOf = (extensions: ExtensionsImport | undefined): HostTypes | undefined =>
  extensions && known.get(extensions);

/** Reads the host modules of `documents`: before anything asks for a signature. */
export async function loadHostTypes(documents: readonly LangiumDocument[]): Promise<void> {
  if (!reader) return;
  const read = reader;
  await Promise.all(
    documents.map(async document => {
      const program = document.parseResult?.value;
      const extensions = isProgram(program)
        ? program.statements.find(isExtensionsImport)
        : undefined;
      if (!extensions?.path || document.uri.scheme !== 'file') return;
      const types = await read(path.resolve(path.dirname(document.uri.fsPath), extensions.path));
      if (types) known.set(extensions, types);
    })
  );
}

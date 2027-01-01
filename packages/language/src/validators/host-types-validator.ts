import type { AstNode, DiagnosticInfo, ValidationAcceptor } from 'langium';
import {
  type ExtensionsImport,
  type HostController,
  type HostDeclaration,
  type HostOperation,
  isHostController,
  isHostFunction,
  isHostOperation,
  isHostRenderer,
  isHostSetup,
} from '../generated/ast.js';
import { type HostSignatureTypes, type HostTypes, hostTypesOf } from '../typing/host-types.js';
import {
  annotated,
  type Field,
  fits,
  has,
  isWritable,
  members,
  showType,
  type Type,
} from '../typing/types.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';

type Report = (message: string, info: DiagnosticInfo<AstNode>) => void;

/** What the quick fix writes in the place of a type (`lsp/host-types-fix.ts`) */
export interface HostMismatchData {
  readonly code: string;
  readonly replacement?: string;
}

const kindOf = (
  declaration: Exclude<HostDeclaration, { $type: 'HostSetup' }>
): Exclude<keyof HostTypes, 'setup'> =>
  isHostOperation(declaration)
    ? 'operations'
    : isHostController(declaration)
      ? 'controllers'
      : isHostFunction(declaration)
        ? 'functions'
        : isHostRenderer(declaration)
          ? 'renderers'
          : 'choreographies';

/** Whether a value of type `from` is sometimes certainly not a `to` */
const canMiss = (from: Type, to: Type): boolean => members(from).some(type => !fits(type, to));

const mismatch = (type: Type): HostMismatchData => ({
  code: diagnosticCode('host-module-mismatch'),
  ...(isWritable(type) ? { replacement: showType(type) } : {}),
});

/**
 * Compares the declarations of `extensions "./host.ts" { … }` with the types of the module itself
 * (spec 070, D16). A warning for what cannot both be true; what the module leaves open, or what
 * TypeScript could not tell, is silent.
 */
export class HostTypesValidator extends BaseValidator {
  checkHostTypes(node: ExtensionsImport, accept: ValidationAcceptor): void {
    const types = hostTypesOf(node);
    if (!types || !this.services.validation.Settings.types) return;
    const report: Report = (message, info) =>
      accept('warning', message, { data: mismatch({ kind: 'any' }), ...info });
    for (const declaration of node.declarations) {
      if (isHostSetup(declaration)) {
        if (!types.setup) {
          report(`'${node.path}' does not export a function 'setup'`, { node: declaration });
        }
        continue;
      }
      const { name } = declaration;
      const kind = kindOf(declaration);
      const exported = types[kind];
      if (!name || !exported) continue;
      if (!Object.keys(exported).includes(name)) {
        report(`'${node.path}' has no '${name}' in the '${kind}' that it exports`, {
          node: declaration,
          property: 'name' as never,
        });
        continue;
      }
      if (isHostOperation(declaration) || isHostController(declaration)) {
        checkParameters(declaration, exported[name], report);
      }
      if (isHostOperation(declaration)) checkResult(declaration, exported[name].gives, report);
    }
  }
}

function checkParameters(
  declaration: HostOperation | HostController,
  { takes }: HostSignatureTypes,
  report: Report
): void {
  if (!takes) return;
  for (const parameter of declaration.parameters) {
    const { name } = parameter;
    if (!name) continue;
    if (!has(takes, name)) {
      report(
        `In the module '${declaration.name}' does not take '${name}', only ${Object.keys(takes)
          .map(each => `'${each}'`)
          .join(', ')}`,
        { node: parameter, property: 'name' }
      );
      continue;
    }
    const { type, optional } = takes[name];
    if (parameter.optional && !optional) {
      report(`'${name}' can be left out here, but in the module '${declaration.name}' needs it`, {
        node: parameter,
        property: 'name',
      });
    }
    const declared = annotated(parameter.type);
    if (canMiss(declared, type)) {
      report(
        `'${name}' is ${showType(declared)} here, but in the module '${declaration.name}' takes ${showType(type)}`,
        { node: parameter, property: 'type', data: mismatch(type) }
      );
    }
  }
}

function checkResult(
  { name, result }: HostOperation,
  gives: Readonly<Record<string, Field>> | undefined,
  report: Report
): void {
  if (!gives) return;
  for (const field of result?.fields ?? []) {
    if (!has(gives, field.key)) {
      report(`In the module '${name}' does not return '${field.key}'`, {
        node: field,
        property: 'key',
      });
      continue;
    }
    const { type } = gives[field.key];
    const declared = annotated(field.type);
    if (canMiss(type, declared)) {
      report(
        `'${field.key}' is ${showType(declared)} here, but in the module '${name}' returns ${showType(type)}`,
        { node: field, property: 'type', data: mismatch(type) }
      );
    }
  }
}

import type { ValidationAcceptor } from 'langium';
import { extensionsImportOf, hostFunctions } from '../compiler/operations/host-operations.js';
import { isBuiltInOperation } from '../compiler/operations/index.js';
import { getController } from '../completion/metadata/controllers.generated.js';
import type { EligianScopeProvider } from '../eligian-scope-provider.js';
import {
  type ExtensionsImport,
  type HostDeclaration,
  isExtensionsImport,
  isHostChoreography,
  isHostController,
  isHostOperation,
  isHostRenderer,
  isHostSetup,
  isProgram,
  isStringLiteral,
  type LibraryImport,
  type OperationCall,
  type Program,
} from '../generated/ast.js';
import { getOperationCallName } from '../utils/operation-call-utils.js';
import { BaseValidator } from './base-validator.js';
import { diagnosticCode } from './codes.js';
import { reportLibraryHostNames } from './operation-call/library-host-names.js';

/** File types esbuild bundles as the host module. */
const MODULE_EXTENSIONS = /\.(m?[jt]s|[jt]sx)$/i;

type HostKind = 'operation' | 'controller' | 'function' | 'renderer' | 'choreography';

const kindOf = (declaration: HostDeclaration): HostKind =>
  isHostOperation(declaration)
    ? 'operation'
    : isHostController(declaration)
      ? 'controller'
      : isHostRenderer(declaration)
        ? 'renderer'
        : isHostChoreography(declaration)
          ? 'choreography'
          : 'function';

/** The kinds without a parameter list, whose built-in names are a `host-name-clash`. */
const NAMED_CLASS_KINDS: ReadonlySet<HostKind> = new Set(['renderer', 'choreography']);

/**
 * Validates `extensions "./host.ts" { … }` (audit idea #24): the module path,
 * the declarations, and `customFunction("…")` names. Operations, controllers,
 * functions, renderers and choreographies share one namespace, as in Eligius
 * (spec 060 phase 3, FR-006): a name is declared once whatever its kind (a second one of the
 * same kind is a duplicate, of another kind `host-name-clash`), and no
 * declaration takes the name of an Eligius operation or controller, because
 * Eligius refuses to register a built-in name. `setup` is not a name but the
 * one engine hook of the module, so it only clashes with a second `setup`.
 */
export class ExtensionsValidator extends BaseValidator {
  checkSingleExtensionsImport(program: Program, accept: ValidationAcceptor): void {
    const imports = program.statements.filter(isExtensionsImport);
    for (const extra of imports.slice(1)) {
      accept('error', 'A program has one extensions import; declare everything in the first one', {
        node: extra,
        data: { code: diagnosticCode('duplicate_extensions_import') },
      });
    }
  }

  checkExtensionsImport(node: ExtensionsImport, accept: ValidationAcceptor): void {
    if (node.path !== undefined) {
      if (!node.path.startsWith('./') && !node.path.startsWith('../')) {
        accept('error', `The extensions module path must be relative ("./${node.path}")`, {
          node,
          property: 'path',
          data: { code: diagnosticCode('extensions_path_not_relative') },
        });
      } else if (!MODULE_EXTENSIONS.test(node.path)) {
        accept('error', 'The extensions module must be a .js, .mjs, .ts, .mts, .jsx or .tsx file', {
          node,
          property: 'path',
          data: { code: diagnosticCode('extensions_path_type') },
        });
      }
    }

    // Every kind a name was declared with, in order: the first one names the
    // clash, and a later declaration of any kind already seen is a duplicate.
    const seen = new Map<string, HostKind[]>();
    let hasSetup = false;
    for (const declaration of node.declarations) {
      if (isHostSetup(declaration)) {
        if (hasSetup) {
          accept('error', "Duplicate 'setup': the host module has one setup function", {
            node: declaration,
            data: { code: diagnosticCode('duplicate_host_declaration') },
          });
        }
        hasSetup = true;
        continue;
      }
      if (!declaration.name) continue;
      const kind = kindOf(declaration);
      const kinds = seen.get(declaration.name);
      const earlier = kinds?.[0];
      if (kinds?.includes(kind)) {
        accept('error', `Duplicate host ${kind} '${declaration.name}'`, {
          node: declaration,
          property: 'name',
          data: { code: diagnosticCode('duplicate_host_declaration') },
        });
      } else {
        if (earlier !== undefined) {
          accept(
            'error',
            `'${declaration.name}' is already declared as a host ${earlier}: names are unique across operations, controllers, functions, renderers and choreographies`,
            {
              node: declaration,
              property: 'name',
              data: { code: diagnosticCode('host-name-clash') },
            }
          );
        }
        seen.set(declaration.name, [...(kinds ?? []), kind]);
      }
      if (kind === 'operation' && isBuiltInOperation(declaration.name)) {
        accept(
          'error',
          `'${declaration.name}' is an Eligius operation: a host operation needs another name`,
          {
            node: declaration,
            property: 'name',
            data: { code: diagnosticCode('host_operation_builtin') },
          }
        );
      }
      if (kind === 'controller' && getController(declaration.name)) {
        accept(
          'error',
          `'${declaration.name}' is an Eligius controller: a host controller needs another name`,
          {
            node: declaration,
            property: 'name',
            data: { code: diagnosticCode('host_controller_builtin') },
          }
        );
      }
      if (NAMED_CLASS_KINDS.has(kind) && earlier === undefined) {
        const builtIn = isBuiltInOperation(declaration.name)
          ? 'operation'
          : getController(declaration.name)
            ? 'controller'
            : undefined;
        if (builtIn) {
          accept(
            'error',
            `'${declaration.name}' is an Eligius ${builtIn}: a ${kind} needs another name`,
            {
              node: declaration,
              property: 'name',
              data: { code: diagnosticCode('host-name-clash') },
            }
          );
        }
      }
      if (isHostOperation(declaration) || isHostController(declaration)) {
        const names = new Set<string>();
        for (const parameter of declaration.parameters) {
          if (names.has(parameter.name)) {
            accept('error', `Duplicate parameter '${parameter.name}'`, {
              node: parameter,
              property: 'name',
              data: { code: diagnosticCode('duplicate_host_parameter') },
            });
          }
          names.add(parameter.name);
        }
        const optional = declaration.parameters.findIndex(parameter => parameter.optional);
        const after = declaration.parameters.slice(optional + 1).find(({ optional }) => !optional);
        // Not an error: calls that give every argument work
        if (optional >= 0 && after) {
          accept(
            'warning',
            `Parameter '${after.name}' is required and comes after '${declaration.parameters[optional].name}', which is optional. Arguments go by position, so a call cannot leave out '${declaration.parameters[optional].name}' alone: put the optional parameters last`,
            {
              node: after,
              property: 'name',
              code: diagnosticCode('required-after-optional'),
            }
          );
        }
      }
    }
  }

  /**
   * `customFunction("name")`: a function the extensions import declares. The programs of a library
   * check its calls (`checkLibraryFunctions`).
   */
  checkCustomFunctionName(call: OperationCall, accept: ValidationAcceptor): void {
    if (getOperationCallName(call) !== 'customFunction') return;
    const name = call.args[0];
    if (!isStringLiteral(name) || !this.getProgram(call)) return;
    const functions = hostFunctions(call).map(f => f.name);
    if (functions.includes(name.value)) return;
    accept(
      'warning',
      functions.length > 0
        ? `Unknown function '${name.value}': the extensions import declares ${functions.map(f => `'${f}'`).join(', ')}`
        : `Unknown function '${name.value}': declare it in an extensions import (extensions "./host.ts" { function ${name.value} })`,
      { node: name, data: { code: diagnosticCode('unknown_host_function') } }
    );
  }

  /** The functions that the library actions a program reaches call, on its import entries. */
  checkLibraryFunctions(node: LibraryImport, accept: ValidationAcceptor): void {
    const program = node.$container;
    if (!isProgram(program)) return;
    const scope = this.services.references.ScopeProvider as EligianScopeProvider;
    reportLibraryHostNames(
      node,
      'function',
      scope.getLibraryFunctionUses(program),
      hostFunctions(program).map(f => f.name),
      extensionsImportOf(program)?.path,
      accept
    );
  }
}

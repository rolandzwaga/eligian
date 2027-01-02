import type { AstNode, ValidationAcceptor } from 'langium';
import {
  controllerMetadata,
  isKnownController,
} from '../../compiler/operations/host-operations.js';
import {
  isArrayLiteral,
  isExtensionsImport,
  isStringLiteral,
  type OperationCall,
  type Program,
} from '../../generated/ast.js';
import { extractLanguageCodes } from '../../labels/index.js';
import type { MissingLabelIDData } from '../../types/code-actions.js';
import { argumentTextKind } from '../../typing/parameter-uses.js';
import { TIME_PLACEHOLDERS } from '../../typing/refusals.js';
import { formatValidationMessage } from '../../utils/error-builder.js';
import { getOperationCallName } from '../../utils/operation-call-utils.js';
import { getTimelines } from '../../utils/program-helpers.js';
import { BaseValidator } from '../base-validator.js';
import { diagnosticCode } from '../codes.js';
import { validateLabelID } from './label-id-validation.js';

/**
 * Validates `addController` calls and label-ID parameters of operation calls
 * against the keys declared in imported locales/labels files (Features 034/035/041).
 *
 * Split out of the former monolithic `OperationCallValidator` (W1) as the
 * "controller / label-ID parameter" check family. The label registry has
 * the keys by then: `checkLocalesImports` runs on the program, before the calls in it.
 */
export class LabelParameterValidator extends BaseValidator {
  /**
   * Feature 035: Validate addController calls (T010)
   *
   * This validator checks addController operations to ensure:
   * - First argument is a valid controller name (string literal)
   * - Controller name exists in CONTROLLERS metadata
   * - Required parameters are provided
   * - No excess parameters are provided
   *
   * Syntax: addController('ControllerName', ...args)
   *
   * @param operation - OperationCall AST node
   * @param accept - Validation acceptor for reporting errors
   */
  checkControllerCall(operation: OperationCall, accept: ValidationAcceptor): void {
    const operationName = getOperationCallName(operation);
    if (operationName !== 'addController') {
      return; // Only validate addController calls
    }

    // Check if first argument is a string literal (controller name)
    const args = operation.args || [];
    if (args.length === 0) {
      // Missing controller name (will be caught by checkParameterCount)
      return;
    }

    const firstArg = args[0];
    if (firstArg.$type !== 'StringLiteral') {
      accept(
        'error',
        "First argument of 'addController' must be a controller name (string literal)",
        {
          node: firstArg,
          data: { code: diagnosticCode('invalid_controller_name_type') },
        }
      );
      return;
    }

    const controllerName = firstArg.value;

    // Check if controller exists
    if (!isKnownController(controllerName, operation)) {
      // A library declares no host controllers: its programs check the name (checkLibraryControllers)
      if (!this.getProgram(operation)) return;
      accept('error', `Unknown controller: '${controllerName}'.`, {
        node: firstArg,
        data: { code: diagnosticCode('unknown_controller') },
      });
      return;
    }

    // Get controller metadata
    const controller = controllerMetadata(controllerName, operation);
    if (!controller) {
      return; // Should not happen if isController returned true
    }

    if (controllerName === 'PositionTextController') this.checkPositionText(operation, accept);
    if (controllerName === 'CaptionsToggleController') this.checkCaptionsToggle(operation, accept);

    // Validate parameter count (args[0] is controller name, args[1+] are parameters)
    const paramArgs = args.slice(1); // Remove controller name from args
    const requiredParams = controller.parameters.filter(p => p.required);
    const totalParams = controller.parameters.length;

    // Check missing required parameters
    if (paramArgs.length < requiredParams.length) {
      const missingParam = requiredParams[paramArgs.length];
      accept(
        'error',
        `Missing required parameter '${missingParam.name}' for controller '${controllerName}'.`,
        {
          node: operation,
          property: 'args',
          data: { code: diagnosticCode('missing_required_parameter') },
        }
      );
      return;
    }

    // Check too many parameters
    if (paramArgs.length > totalParams) {
      accept(
        'error',
        `Too many parameters for controller '${controllerName}'. Expected ${totalParams} parameter(s), got ${paramArgs.length}.`,
        {
          node: operation,
          property: 'args',
          data: { code: diagnosticCode('too_many_parameters') },
        }
      );
      return;
    }
  }

  /**
   * Report a label-ID validation error, attaching Feature 041 quick-fix data.
   *
   * Single source of truth (D29) for the diagnostic-data block that was
   * duplicated across the LabelController argument check and the single/array
   * label-ID parameter checks. When the error is an `unknown_label_id` and the
   * labels file URI is known, the richer `MissingLabelIDData` payload is attached
   * so the quick fix can create the missing entry; otherwise only the code is.
   *
   * @param node - The string-literal node the diagnostic is reported on
   * @param error - The label-ID validation error (code, message, optional hint)
   * @param labelId - The offending label ID literal value
   * @param labelsFileUri - Labels file URI, when resolvable
   * @param languageCodes - Language codes for the quick-fix entry template
   * @param accept - Langium validation acceptor
   * @param property - Optional property of `node` the diagnostic is anchored on
   */
  private reportLabelIDError(
    node: AstNode,
    error: { code: string; message: string; hint?: string },
    labelId: string,
    labelsFileUri: string | undefined,
    languageCodes: string[],
    accept: ValidationAcceptor,
    property?: string
  ): void {
    // Feature 041: Include extended diagnostic data for quick fix
    const diagnosticData: MissingLabelIDData | { code: string } =
      error.code === 'unknown_label_id' && labelsFileUri
        ? {
            code: error.code,
            labelId,
            labelsFileUri,
            languageCodes,
          }
        : { code: error.code };

    accept('error', formatValidationMessage(error.message, error.hint), {
      node,
      property,
      data: diagnosticData,
    });
  }

  /**
   * Validate one translation key against the program's imported locales (spec 061
   * FR-024: a route's `label key`). Same codes (`unknown_label_id`,
   * `no_labels_import`) and the same `MissingLabelIDData` quick-fix payload as the
   * label-ID parameters of operation calls.
   *
   * @param node - The node the diagnostic is reported on
   * @param property - The property of `node` holding the key, unless `node` is the key
   * @param labelId - The translation key
   * @param accept - Langium validation acceptor
   */
  checkTranslationKey(
    node: AstNode,
    property: string | undefined,
    labelId: string,
    accept: ValidationAcceptor
  ): void {
    if (!this.services) return;

    const labelRegistry = this.services.labels.LabelRegistry;

    const programNode = this.getProgram(node);
    const documentUri = programNode?.$document?.uri?.toString();
    if (!programNode || !documentUri) return;

    const error = validateLabelID(documentUri, labelId, labelRegistry);
    if (error) {
      this.reportLabelIDError(
        node,
        error,
        labelId,
        labelRegistry.getLabelsFileUri(documentUri),
        extractLanguageCodes(programNode),
        accept,
        property
      );
      return;
    }
    const { name, message } = this.translationProblem(programNode, documentUri, labelId) ?? {};
    if (!name || !message || !this.services.validation.Settings.types) return;
    accept('warning', message, { node, property: property as never, code: diagnosticCode(name) });
  }

  /** What the translations of a key that exists lack */
  private translationProblem(
    program: Program,
    documentUri: string,
    labelId: string
  ):
    | {
        readonly name: 'translation-missing' | 'translation-placeholders';
        readonly message: string;
      }
    | undefined {
    const registry = this.services.labels.LabelRegistry;
    const label = registry.findLabelMetadata(documentUri, labelId);
    if (!label || registry.mayHaveMoreKeys(documentUri)) return undefined;
    // One without any translation is reported once, at the import
    const missing = (program.languages?.entries ?? [])
      .map(({ code }) => code)
      .filter(
        code => !label.languageCodes.includes(code) && registry.hasTranslations(documentUri, code)
      );
    if (missing.length > 0) {
      const languages = missing.map(code => `"${code}"`).join(' and ');
      return {
        name: 'translation-missing',
        message: `'${labelId}' has no translation in ${languages}: there is no text in that language`,
      };
    }
    const placeholders = Object.entries(label.placeholders ?? {});
    const all = [...new Set(placeholders.flatMap(([, names]) => names))];
    const lacking = placeholders.flatMap(([language, names]) => {
      const absent = all.filter(name => !names.includes(name));
      return absent.length > 0
        ? [`the one in "${language}" has no ${absent.map(name => `{{${name}}}`).join(', ')}`]
        : [];
    });
    return lacking.length > 0
      ? {
          name: 'translation-placeholders',
          message: `The translations of '${labelId}' differ: ${lacking.join(', ')}`,
        }
      : undefined;
  }

  /** The text of a `PositionTextController` gets the time in the place of its placeholders */
  private checkPositionText(operation: OperationCall, accept: ValidationAcceptor): void {
    const [, , key] = operation.args;
    const uri = this.getProgram(operation)?.$document?.uri.toString();
    if (!isStringLiteral(key) || !uri || !this.services.validation.Settings.types) return;
    const label = this.services.labels.LabelRegistry.findLabelMetadata(uri, key.value);
    if (!label) return;
    const names = [...new Set(Object.values(label.placeholders ?? {}).flat())];
    const unknown = names.find(name => !TIME_PLACEHOLDERS.includes(name));
    const known = TIME_PLACEHOLDERS.map(name => `{{${name}}}`).join(', ');
    if (names.length > 0 && unknown === undefined) return;
    accept(
      'warning',
      unknown === undefined
        ? `The translations of '${key.value}' have no placeholder, so the text is always the same: write one of ${known}`
        : `The translations of '${key.value}' have the placeholder '{{${unknown}}}', which a 'PositionTextController' does not fill in: it knows ${known}`,
      { node: key, code: diagnosticCode('translation-placeholders') }
    );
  }

  /** A button for captions in a program where no timeline has them */
  private checkCaptionsToggle(operation: OperationCall, accept: ValidationAcceptor): void {
    const program = this.getProgram(operation);
    if (!program || !this.services.validation.Settings.types) return;
    if (getTimelines(program).some(({ captions }) => captions.length > 0)) return;
    // A host module can give a timeline its own source
    if (program.statements.some(isExtensionsImport)) return;
    accept(
      'warning',
      'No timeline has captions, so this button never does anything. Use: captions { "en-US" "./film.en.vtt" } in the video or audio timeline',
      { node: operation.args[0], code: diagnosticCode('captions-missing') }
    );
  }

  /**
   * The translation keys among the arguments of a call (features 034 and 035): of an operation, a
   * controller, or an action that gives them to one. A literal, or a list with literals.
   */
  checkLabelIDParameter(operation: OperationCall, accept: ValidationAcceptor): void {
    for (const [index, argument] of operation.args.entries()) {
      const texts = (isArrayLiteral(argument) ? argument.elements : [argument]).filter(
        isStringLiteral
      );
      if (texts.length === 0 || argumentTextKind(operation, index) !== 'labelId') continue;
      for (const text of texts) this.checkTranslationKey(text, undefined, text.value, accept);
    }
  }
}

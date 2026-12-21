/**
 * Spec 060 phase 4: where a shader import may go (FR-007) and the two ways a
 * shader file would reach the DOM as HTML (FR-009).
 */

import type { AstNode, ValidationAcceptor } from 'langium';
import {
  type DefaultImport,
  isDefaultImport,
  isNamedImport,
  type NamedImport,
  type VariableReference,
} from '../generated/ast.js';
import { inferAssetType } from '../utils/asset-type-inference.js';
import { isInRendererOptions, isShaderImport } from '../utils/shader-imports.js';
import { diagnosticCode } from './codes.js';

/** FR-007: the message of `shader-outside-renderer-options`. */
export const shaderOutsideRendererOptionsMessage = (name: string): string =>
  `The shader import '${name}' can only be used inside the rendererOptions object of ` +
  `addController("CanvasController", …): templates are not sanitised and must only reach a renderer`;

const shaderAsHtmlMessage = (path: string): string =>
  `"${path}" is a shader: a shader file can only be imported as a shader and used in ` +
  `rendererOptions, never as HTML`;

export class ShaderValidator {
  /** FR-007: a reference to a shader import outside rendererOptions → shader-outside-renderer-options on the reference. */
  checkShaderReference(ref: VariableReference, accept: ValidationAcceptor): void {
    // The scope holds NamedImport descriptions too (FR-006); the generated type says VariableDeclaration
    const target: AstNode | undefined = ref.variable?.ref;
    if (!isNamedImport(target) || !isShaderImport(target) || isInRendererOptions(ref)) return;
    accept('error', shaderOutsideRendererOptionsMessage(target.name), {
      node: ref,
      code: diagnosticCode('shader-outside-renderer-options'),
    });
  }

  /** FR-009: `layout "<shader path>"` (on path) and `import x from "<shader path>" as html` (on assetType) → shader-file-as-html. */
  checkShaderAsHtml(node: DefaultImport | NamedImport, accept: ValidationAcceptor): void {
    if (!node.path || inferAssetType(node.path) !== 'shader') return;
    const message = shaderAsHtmlMessage(node.path);
    const code = diagnosticCode('shader-file-as-html');
    if (isDefaultImport(node)) {
      if (node.type === 'layout') accept('error', message, { node, property: 'path', code });
    } else if (node.assetType === 'html') {
      accept('error', message, { node, property: 'assetType', code });
    }
  }
}

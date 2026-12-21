/**
 * Spec 060 phase 4: shader imports delivered to a renderer as `template:` names (D3).
 *
 * Pure helpers (no services, no I/O): the template name of a shader import,
 * the BOM strip, the rendererOptions placement predicate and the templates
 * map a compiled program carries.
 */

import { posix } from 'node:path';
import type { AstNode } from 'langium';
import {
  isArrayLiteral,
  isObjectLiteral,
  isObjectProperty,
  isOperationCall,
  type Program,
} from '../generated/ast.js';
import { canvasRendererArgument } from '../validators/operation-call/renderer-validator.js';
import { getShaderImports } from './program-helpers.js';

export { getShaderImports, isShaderImport } from './program-helpers.js';

/** The prefix of an Eligius template placeholder (`template:<name>`). */
export const TEMPLATE_PREFIX = 'template:';

const NAME_PREFIX = 'shader/';

/**
 * D3 / FR-005: `shader/` + the import path, `\` → `/`, POSIX-normalised;
 * a leading `..` is kept.
 *
 * `'./globe.frag'` → `'shader/globe.frag'`;
 * `'../shared/noise.glsl'` → `'shader/../shared/noise.glsl'`.
 */
export function shaderTemplateName(importPath: string): string {
  return NAME_PREFIX + posix.normalize(importPath.replace(/\\/g, '/'));
}

/** FR-010: one leading U+FEFF removed; every other character kept. */
export function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

/**
 * FR-007 / FR-028: `node` is inside the object literal that is argument 3
 * (rendererOptions) of `addController("CanvasController", …)`, at any depth
 * through object values and array elements. Every other container (a binary
 * expression, a const, a condition, another argument, an argument 3 that is
 * not an object literal) answers false. Works on Langium's synthetic
 * completion node: it only follows `$container`.
 */
export function isInRendererOptions(node: AstNode): boolean {
  let child: AstNode = node;
  let parent: AstNode | undefined = node.$container;
  while (
    parent !== undefined &&
    ((isObjectProperty(parent) && parent.value === child) ||
      isObjectLiteral(parent) ||
      isArrayLiteral(parent))
  ) {
    child = parent;
    parent = parent.$container;
  }
  return (
    isObjectLiteral(child) &&
    isOperationCall(parent) &&
    child.$containerProperty === 'args' &&
    child.$containerIndex === 3 &&
    canvasRendererArgument(parent) !== undefined
  );
}

/**
 * FR-010 / FR-029: the templates map of a program, from the asset loader's
 * shaderTexts (import path → text; never the name-keyed importMap, whose
 * `layout` / `styles` / `provider` / `locales` keys a default import can
 * overwrite): for each shader import, `shaderTexts[imp.path]`; one entry per
 * distinct template name (the first import wins), BOM-stripped, keys in
 * import order; undefined when shaderTexts is absent or no shader import's
 * text was loaded.
 */
export function buildShaderTemplates(
  program: Program,
  shaderTexts: Readonly<Record<string, string>> | undefined
): Readonly<Record<string, string>> | undefined {
  // Every key below starts with `shader/` and every import path is relative,
  // so no lookup meets an Object.prototype member.
  const result: Record<string, string> = {};
  let empty = true;
  for (const imp of getShaderImports(program)) {
    const text = shaderTexts?.[imp.path];
    if (text === undefined) continue;
    const name = shaderTemplateName(imp.path);
    if (name in result) continue;
    result[name] = stripBom(text);
    empty = false;
  }
  return empty ? undefined : Object.freeze(result);
}

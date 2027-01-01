/** Compile errors for specs: a constructor per kind, which only adds the tag. */
import type { CompilerError } from '../errors/index.js';

const creator =
  <Tag extends CompilerError['_tag']>(tag: Tag) =>
  (fields: Omit<Extract<CompilerError, { _tag: Tag }>, '_tag'>) =>
    ({ _tag: tag, ...fields }) as Extract<CompilerError, { _tag: Tag }>;

export const createParseError = creator('ParseError');
export const createValidationError = creator('ValidationError');
export const createTypeError = creator('TypeError');
export const createTransformError = creator('TransformError');
export const createEmitError = creator('EmitError');

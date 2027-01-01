/** There is no TypeScript compiler in the browser, so nothing asks for a module. */
export const createRequire = (): never => {
  throw new Error('The playground has no modules to resolve');
};

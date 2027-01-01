/** The parser of sucrase, in the files that the bundle has anyway; the package has no types for it */
declare module 'sucrase/dist/esm/parser/index.js' {
  export function parse(
    code: string,
    isJsx: boolean,
    isTypeScript: boolean,
    isFlow: boolean
  ): { readonly tokens: readonly { readonly start: number; readonly end: number }[] };
}

/** esbuild.mjs */
declare const GSAP: { readonly files: Readonly<Record<string, string>> };

/** The packages that a host module can import: the frame has them anyway, or loads them (GSAP) */
export const HOST_PACKAGES: readonly string[] = [
  'eligius',
  'jquery',
  'lottie-web',
  ...Object.keys(GSAP.files).map(name => (name === 'gsap' ? name : `gsap/${name}`)),
];

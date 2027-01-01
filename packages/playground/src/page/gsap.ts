/**
 * GSAP for the programs that use it. Its licence allows that, but it is not open source, so the
 * website has no copy: it comes from a public CDN, and only when a program needs it. The browser
 * refuses a file that is not exactly the one in the npm package that this was built with.
 */

/** esbuild.mjs: the version, and the hash of each file by its name without `.min.js` */
declare const GSAP: { readonly version: string; readonly files: Readonly<Record<string, string>> };

const CDN = 'https://cdn.jsdelivr.net';

const globals = globalThis as Record<string, unknown>;
const loading = new Map<string, Promise<void>>();

function loadFile(name: string): Promise<void> {
  const known = loading.get(name);
  if (known) return known;
  const loaded = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${CDN}/npm/gsap@${GSAP.version}/dist/${name}.min.js`;
    script.integrity = GSAP.files[name]!;
    script.crossOrigin = 'anonymous';
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      // The next version of the program tries again
      loading.delete(name);
      reject(new Error(`GSAP could not be loaded from ${new URL(CDN).host}`));
    };
    document.head.append(script);
  });
  loading.set(name, loaded);
  return loaded;
}

const IN_CONFIG = /"systemName":"(tween|loadGsap|runChoreography)"/;
const IN_CODE = /\brequire\((['"])gsap(?:\/(\w+))?\1\)/g;

/**
 * Loads what the program needs, and gives it as the packages that its host module imports
 *
 * @param code of the host module (host-module.ts)
 */
export async function gsapFor(config: unknown, code = ''): Promise<Record<string, unknown>> {
  const imports = [...code.matchAll(IN_CODE)];
  if (imports.length === 0 && !IN_CONFIG.test(JSON.stringify(config))) return {};
  const plugins = [...new Set(imports.flatMap(([, , plugin]) => plugin ?? []))];
  // A plugin registers itself with the GSAP that is there
  await loadFile('gsap');
  await Promise.all(plugins.map(loadFile));
  const asPackage = (name: string) => ({ [name]: globals[name], default: globals[name] });
  return {
    gsap: asPackage('gsap'),
    ...Object.fromEntries(plugins.map(name => [`gsap/${name}`, asPackage(name)])),
  };
}

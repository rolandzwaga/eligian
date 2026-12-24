/**
 * Stands in for the `gsap` package in the preview bundle (esbuild alias): GSAP is
 * not open source and is not shipped with the extension. The preview takes the
 * copy the presentation's project installed (host-registrations.ts sets it on
 * the page). Without one the import throws, which Eligius reports as a missing
 * `gsap`.
 *
 * Eligius keeps the object it imported for as long as the preview is open, while
 * every save of the host module brings a new bundle with a GSAP of its own. So it
 * gets a stand-in that always reaches the current one: the copy the host
 * module's plugins and choreographies use.
 */
const current = () => {
  const { __eligianGsap: gsap } = globalThis;
  if (!gsap) throw new Error('gsap is not installed in the project of this presentation');
  return gsap;
};

const standIn = new Proxy(
  {},
  {
    get(_target, property) {
      const gsap = current();
      const value = gsap[property];
      return typeof value === 'function' ? value.bind(gsap) : value;
    },
  }
);

Object.defineProperty(exports, 'gsap', {
  enumerable: true,
  get() {
    current();
    return standIn;
  },
});

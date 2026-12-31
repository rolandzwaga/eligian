//@ts-check
const twoDigits = (/** @type {number} */ part) => part.toString().padStart(2, '0');

/**
 * Says with the time when a build of esbuild succeeded: with --watch, one line per rebuild.
 *
 * @param {string} success
 * @returns {import('esbuild').Plugin}
 */
export const reportBuilds = success => ({
  name: 'report-builds',
  setup(build) {
    build.onEnd(({ errors }) => {
      if (errors.length > 0) return;
      const now = new Date();
      const time = [now.getHours(), now.getMinutes(), now.getSeconds()].map(twoDigits).join(':');
      console.log(`[${time}] ${success}`);
    });
  },
});

import { defineConfig } from 'wxt';

/**
 * Takes the assignment to `innerHTML` out of Preact, which has it for `dangerouslySetInnerHTML`. The
 * extension never uses that: what comes from the page is shown as text only. So it cannot be used by
 * accident either, and Mozilla's linter has nothing to warn about.
 */
const withoutInnerHtml = {
  name: 'without-inner-html',
  transform(code: string, id: string) {
    if (!/[\\/]preact[\\/]dist[\\/]preact\.mjs$/.test(id)) return;
    const assignment = /\(\w+\.innerHTML=\w+\.__html\)/g;
    if (code.match(assignment)?.length !== 1) {
      throw new Error('Preact sets innerHTML in another way now: see withoutInnerHtml');
    }
    return { code: code.replace(assignment, '0'), map: null };
  },
};

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  imports: false,
  manifestVersion: 3,
  vite: () => ({ plugins: [withoutInnerHtml] }),
  // The sources for Mozilla are the script `zip:sources`: WXT leaves out the lock file
  zip: { artifactTemplate: 'eligius-devtools-{{version}}-{{browser}}.zip', zipSources: false },
  manifest: ({ browser }) => ({
    name: 'Eligius DevTools',
    homepage_url: 'https://eligian.dev/devtools/',
    ...(browser === 'firefox'
      ? {
          browser_specific_settings: {
            gecko: {
              id: 'devtools@eligian.dev',
              // The first that knows the next key, also on Android (desktop: 140)
              strict_min_version: '142.0',
              // It sends nothing anywhere
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '111' }),
  }),
});

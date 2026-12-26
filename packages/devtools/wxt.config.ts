import { defineConfig } from 'wxt';

export default defineConfig({
  srcDir: 'src',
  outDir: 'dist',
  imports: false,
  manifestVersion: 3,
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
              strict_min_version: '128.0',
              // It sends nothing anywhere
              data_collection_permissions: { required: ['none'] },
            },
          },
        }
      : { minimum_chrome_version: '111' }),
  }),
});

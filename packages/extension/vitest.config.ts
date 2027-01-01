import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { reporters } from '../../scripts/vitest-reporters.js';

export default defineConfig({
  test: {
    reporters,
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./src/extension/__tests__/vitest.setup.ts'],
  },
  resolve: {
    alias: {
      vscode: fileURLToPath(
        new URL('./src/extension/__tests__/__mocks__/vscode.ts', import.meta.url)
      ),
    },
  },
});

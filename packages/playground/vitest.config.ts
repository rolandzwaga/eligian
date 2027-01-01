import { defineConfig } from 'vitest/config';
import { reporters } from '../../scripts/vitest-reporters.js';

export default defineConfig({
  test: {
    include: ['src/**/*.spec.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    reporters,
  },
});

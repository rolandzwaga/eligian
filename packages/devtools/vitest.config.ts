import { defineConfig } from 'vitest/config';
import { reporters } from '../../scripts/vitest-reporters.js';

export default defineConfig({
  test: {
    name: 'devtools',
    environment: 'jsdom',
    include: ['src/**/*.spec.{ts,tsx}'],
    reporters,
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { name: 'devtools', environment: 'jsdom', include: ['src/**/*.spec.{ts,tsx}'] },
});

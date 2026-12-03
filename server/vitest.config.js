import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    globals: false,
    restoreMocks: true,
    env: { NODE_ENV: 'test' },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.js'],
      exclude: ['src/index.js', 'src/db/**', 'src/repositories/neo4j/**', 'src/providers/llm/compatible.provider.js'],
      thresholds: { lines: 55, functions: 50, branches: 45, statements: 55 },
    },
  },
});

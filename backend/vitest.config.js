import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globalSetup: ['./tests/globalSetup.js'],
    setupFiles: ['./tests/setup.js'],
    // Все тестовые файлы используют одну in-memory базу — выполняем последовательно
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup-env.ts'],
    // Semua file test berbagi satu database test, jadi dijalankan bergantian.
    fileParallelism: false,
  },
});

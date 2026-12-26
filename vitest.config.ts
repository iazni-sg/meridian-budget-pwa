import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  assetsInclude: ['**/*.xlsx'],
  test: {
    globals: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'node',
          include: ['src/services/**/*.test.ts', 'src/utils/**/*.test.ts'],
          exclude: ['src/services/__tests__/sheets.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          setupFiles: './src/test/setup.ts',
          include: [
            'src/components/**/*.test.{ts,tsx}',
            'src/security/**/*.test.ts',
            'src/services/__tests__/sheets.test.ts',
          ],
        },
      },
    ],
  },
});

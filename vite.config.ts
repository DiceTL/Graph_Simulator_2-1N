import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        main: new URL('./index.html', import.meta.url).pathname,
        prototypeRouting: new URL('./prototype-routing.html', import.meta.url).pathname,
      },
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    testTimeout: 15000,
  },
});

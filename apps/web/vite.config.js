import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    preserveSymlinks: true,
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  envDir: '../..',
  server: { host: true, port: 5173 },
  test: { environment: 'jsdom', setupFiles: ['./src/test/setup.js'], exclude: ['node_modules/**', 'e2e/**'], testTimeout: 15000 },
});

import { defineConfig, build } from 'vite';
import react from '@vitejs/plugin-react';

// base './' keeps every asset URL relative, which is what a chrome-extension:// page needs.
export default defineConfig({
  base: './',
  plugins: [
    react(),
    {
      // after the app is built, build the injectable overlay (one classic script) into the same dist/ folder
      name: 'spidey-overlay',
      apply: 'build',
      async closeBundle() {
        await build({ configFile: 'vite.overlay.config.ts', logLevel: 'warn' });
      },
    },
  ],
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
  server: { port: 5173, strictPort: true },
});

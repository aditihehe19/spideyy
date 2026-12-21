import { defineConfig } from 'vite';

// The overlay is injected with chrome.scripting.executeScript, which needs ONE classic script (no ES imports).
export default defineConfig({
  publicDir: false,
  build: {
    outDir: 'dist', emptyOutDir: false, target: 'es2022', minify: true,
    lib: { entry: 'src/overlay/entry.ts', formats: ['iife'], name: 'SpideyOverlay', fileName: () => 'overlay.js' },
  },
});

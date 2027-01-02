import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { strategyRuntime } from './scripts/strategy-runtime.mjs';
import { offlineGallery } from './scripts/pwa.mjs';

export default defineConfig({
  plugins: [react(), strategyRuntime(), offlineGallery()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-dom/client'],
          network: ['peerjs'],
          // Cache the preview engine and its portable worker source together.
          'visual-rules': ['./src/visual-runtime.js', './src/visual-runtime.js?raw', './src/visual-lines.js?raw'],
        },
      },
    },
  },
});

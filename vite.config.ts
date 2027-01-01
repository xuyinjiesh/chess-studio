import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlineGallery } from './scripts/pwa.mjs';

export default defineConfig({
  plugins: [react(), offlineGallery()],
  server: { port: 5173 },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom', 'react-dom/client'],
          network: ['peerjs'],
        },
      },
    },
  },
});

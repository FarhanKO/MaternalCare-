import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      // the clinical rules, shared with the server: one copy, so they cannot disagree
      '@clinical': fileURLToPath(new URL('../clinical/index.mjs', import.meta.url)),
    },
  },
  build: {
    rollupOptions: {
      output: {
        /*
         * The chart library (~370 KB) and the framework change far less often
         * than the app, so they get their own long-cached files: after an
         * update a phone re-downloads only the app code.
         */
        manualChunks: {
          react: ['react', 'react-dom', 'react-router-dom'],
          charts: ['recharts'],
          motion: ['framer-motion'],
          clinical: ['@clinical'],
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    fs: { allow: ['..'] },
  },
});

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev/preview server binds to 0.0.0.0 so the Arena live preview can reach it.
// allowedHosts: true permits the proxied preview hostname (*.e2b.app).
//
// Performance: production build splits heavy vendors (React, Firebase,
// Recharts) into long-lived cacheable chunks, and App.tsx lazy-loads every
// route except Home — so public visitors never download dashboard/chart code.
// Firebase is additionally loaded lazily at runtime (see lib/firebase.ts), so
// the ~170 KB gzipped SDK is never on the public critical path.
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
    allowedHosts: true,
  },
  build: {
    // Target modern browsers: smaller output, better minification, no legacy cruft.
    target: 'es2020',
    // Don't report every chunk's gzipped size (it only slows the build log).
    reportCompressedSize: false,
    // The Firebase + Recharts vendor chunks legitimately exceed 500 KB; silence
    // the misleading "chunk too large" warning without changing behaviour.
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-firebase': ['firebase/app', 'firebase/auth', 'firebase/firestore', 'firebase/functions', 'firebase/analytics'],
          'vendor-charts': ['recharts'],
        },
      },
    },
  },
});

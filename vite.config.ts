import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev/preview server binds to 0.0.0.0 so the Arena live preview can reach it.
// allowedHosts: true permits the proxied preview hostname (*.e2b.app).
//
// Performance: production build splits heavy vendors (React, Firebase,
// Recharts) into long-lived cacheable chunks, and App.tsx lazy-loads every
// route except Home — so public visitors never download dashboard/chart code.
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

import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Dev/preview server binds to 0.0.0.0 so the Arena live preview can reach it.
// allowedHosts: true permits the proxied preview hostname (*.e2b.app).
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
});

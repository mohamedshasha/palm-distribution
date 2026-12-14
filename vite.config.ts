import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import pkg from './package.json' with { type: 'json' };

// Served from a sub-folder on GitHub Pages (BASE_PATH=/palm-distribution/), from / elsewhere.
const base = process.env.BASE_PATH || '/';

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [
    react(),
    VitePWA({
      // The app shows its own "new version available" prompt; user data in
      // IndexedDB is never touched by a service-worker update.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon-64.png', 'apple-touch-icon.png', 'client-logo.png'],
      manifest: {
        id: base,
        name: 'فارما ليست — Palm Distribution',
        short_name: 'فارما ليست',
        description: 'كتالوج أدوية ومستلزمات طبية وأسعارها يعمل دون إنترنت',
        lang: 'ar',
        dir: 'rtl',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F7F9FA',
        theme_color: '#087F5B',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,woff}'],
        navigateFallback: base + 'index.html',
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    chunkSizeWarningLimit: 1200,
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
});

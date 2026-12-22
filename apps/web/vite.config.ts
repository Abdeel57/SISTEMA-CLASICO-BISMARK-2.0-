import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // El registro lo hace la app (lib/pwa/swUpdate.ts). La versión nueva entra
      // sola salvo que el rifero tenga el administrador abierto: ahí espera a
      // que toque «Actualizar» (ver sw.ts).
      registerType: 'prompt',
      injectRegister: false,
      // SW personalizado (push + notificationclick + caché del boleto + bg-sync).
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        // Precachear el shell; el HTML lo sirve navigateFallback en runtime.
        // webp: logos de bancos y métodos de pago (el boleto digital los muestra
        // también sin conexión).
        globPatterns: ['**/*.{js,css,html,svg,png,webp,ico,woff2}'],
      },
      // Íconos con prefijo "bismark-": el navegador guarda favicon e ícono de la app
      // instalada por URL; con un nombre nuevo no puede seguir mostrando uno viejo.
      includeAssets: [
        'favicon.ico',
        'bismark-favicon.svg',
        'bismark-favicon-32.png',
        'bismark-icon.svg',
        'bismark-icon-192.png',
        'bismark-icon-512.png',
        'bismark-maskable-512.png',
        'bismark-apple-touch-icon.png',
        'bismark-badge-96.png',
        'og-default.png',
        'offline.html',
        // Manifest dedicado del administrador (marca Bismark, abre directo en /admin).
        // El manifest público lo genera vite-plugin-pwa; este es estático.
        'admin.webmanifest',
      ],
      manifest: {
        name: 'Rifas y sorteos',
        short_name: 'Rifas',
        description: 'Aparta tus boletos, paga fácil y recibe tu boleto digital con QR.',
        // Negro de la intro: la pantalla de bienvenida de la PWA instalada se
        // continúa sin salto con la animación de entrada.
        theme_color: '#0A0A0A',
        background_color: '#0A0A0A',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        lang: 'es-MX',
        icons: [
          // PNG (instalación real en iOS/Android, instalabilidad de Lighthouse).
          { src: '/bismark-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/bismark-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/bismark-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          // SVG escalable como extra para navegadores que lo soporten.
          { src: '/bismark-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      devOptions: { enabled: false, type: 'module' },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@bismark/shared': fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    proxy: {
      // Proxy de la API en desarrollo para compartir cookies same-origin.
      // El backend monta sus rutas bajo /api (mismo path que en producción).
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
      },
      // Archivos subidos (imágenes) servidos por la API.
      '/uploads': { target: 'http://localhost:4000', changeOrigin: true },
      '/demo-assets': { target: 'http://localhost:4000', changeOrigin: true },
    },
  },
});

import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vitest/config'
import { devApi } from './vite.devApi.ts'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    devApi(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['favicon.svg', 'icons/icon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        // Identidad estable de la app (la usan Chrome y el APK/TWA para saber que es la misma app aunque cambie start_url).
        id: '/',
        categories: ['health', 'fitness'],
        name: 'GymTrack',
        short_name: 'GymTrack',
        description: 'Calorías, macros y entrenamiento para tu recomposición corporal.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0f0e0d',
        theme_color: '#0f0e0d',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        // Las pantallas de arranque de iOS (public/splash) las pide Safari por su cuenta: no se precargan en los demás dispositivos.
        globIgnores: ['splash/**'],
        navigateFallback: '/index.html',
        // La API nunca se sirve desde la caché ni se reemplaza por index.html.
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        // Avisos de fin de descanso con la app en segundo plano (ver public/rest-timer-sw.js).
        importScripts: ['rest-timer-sw.js'],
        // Fotos de ejercicios (CDN jsDelivr): se guardan al verlas para poder verlas sin conexión.
        runtimeCaching: [
          {
            urlPattern: ({ url }: { url: URL }) =>
              url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/gh/yuhonas/free-exercise-db@'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'exercise-images',
              expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 90 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
})

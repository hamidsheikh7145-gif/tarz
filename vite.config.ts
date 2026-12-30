import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// Normalize base path so it works for local ("/"), GitHub Pages ("/tarz/"), and Capacitor ("./")
const isCapacitorBuild = process.env.CAPACITOR_BUILD === '1'
const rawBase = isCapacitorBuild ? './' : process.env.VITE_BASE_PATH || './'
const base =
  rawBase === './' ? './' : `/${rawBase.replace(/^\/+|\/+$/g, '')}/`.replace('//', '/')
const manifestBase = base === './' ? './' : base

export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    ...(isCapacitorBuild
      ? []
      : [
          VitePWA({
            registerType: 'autoUpdate',
            injectRegister: false,
            manifest: {
              id: manifestBase,
              name: 'Tarz',
              short_name: 'Tarz',
              description: 'A tactile minimalist, offline-first notes manager, vault, and task studio.',
              start_url: manifestBase,
              scope: manifestBase,
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#F2F5F9',
        theme_color: '#F2F5F9',
        share_target: {
          action: manifestBase,
          method: 'GET',
          params: {
            title: 'share_title',
            text: 'share_text',
            url: 'share_url',
          },
        },
        icons: [
          {
            src: 'icon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: 'pwa-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: 'pwa-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        navigateFallback: base === './' ? 'index.html' : `${base}index.html`,
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: {
              cacheName: 'google-fonts-stylesheets',
              expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
            },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-webfonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
          }),
        ]),
  ],
})

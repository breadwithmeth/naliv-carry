import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import legacy from '@vitejs/plugin-legacy'
import { VitePWA } from 'vite-plugin-pwa'
import { legacyCssCompat } from './build/legacyCssCompat'

// https://vite.dev/config/
export default defineConfig({
  css: {
    postcss: {
      plugins: [legacyCssCompat()],
    },
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    react(),
    legacy({
      targets: ['iOS >= 12', 'Android >= 5', 'Chrome >= 49', 'Firefox >= 52', 'Safari >= 12'],
      additionalLegacyPolyfills: ['regenerator-runtime/runtime'],
      // Современная сборка (ES-модули) идёт и в WebView начиная с Chrome 64 / iOS 12: полифиллы
      // для неё подбираются по тому, что реально используется в коде, а не весь core-js.
      modernPolyfills: true,
    }),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      manifest: {
        id: '/',
        name: 'Naliv Carry Courier',
        short_name: 'NalivCarry',
        description: 'Мобильное приложение курьера Naliv Carry',
        lang: 'ru',
        theme_color: '#141314',
        background_color: '#141314',
        display: 'standalone',
        display_override: ['standalone', 'minimal-ui'],
        orientation: 'portrait',
        start_url: '/',
        scope: '/',
        categories: ['business', 'productivity'],
        icons: [
          {
            src: '/icons/pwa-192.svg',
            sizes: '192x192',
            type: 'image/svg+xml',
            purpose: 'any',
          },
          {
            src: '/icons/pwa-512.svg',
            sizes: '512x512',
            type: 'image/svg+xml',
            purpose: 'any maskable',
          },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        // Legacy-бандлы нужны только очень старым WebView, они загрузят их по сети.
        // Без этого при первом открытии service worker скачивал обе сборки (~3 МБ).
        globIgnores: ['**/*-legacy-*.js'],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
  build: {
    // Split heavy vendor libraries into separate cached chunks so the entry
    // chunk parses faster on cold starts inside the Telegram WebView.
    rollupOptions: {
      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom', 'react-router-dom'],
          'vendor-antd': ['antd', '@ant-design/icons'],
        },
      },
    },
  },
})

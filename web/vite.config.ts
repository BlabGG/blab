/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { reactRouter } from '@react-router/dev/vite'
import { VitePWA } from 'vite-plugin-pwa'

const isTest = !!process.env.VITEST;
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8081';
const apiProxySecure = process.env.VITE_API_PROXY_SECURE !== 'false';
const rtcProxyTarget = process.env.VITE_RTC_PROXY_TARGET
  || (process.env.VITE_API_PROXY_TARGET ? apiProxyTarget : 'http://localhost:7880');
const rtcProxySecure = process.env.VITE_RTC_PROXY_SECURE
  ? process.env.VITE_RTC_PROXY_SECURE !== 'false'
  : apiProxySecure;

// https://vite.dev/config/
export default defineConfig({
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: "./app/test/setup.ts",
  },
  plugins: [
    {
      name: 'well-known-404',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.startsWith('/.well-known/')) {
            res.statusCode = 404
            res.end()
            return
          }
          next()
        })
      },
    },
    isTest ? react() : reactRouter(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: null,
      strategies: 'injectManifest',
      srcDir: 'app',
      filename: 'sw.ts',
      manifest: {
        name: 'Blab',
        short_name: 'Blab',
        start_url: '/',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#1a1a2e',
        theme_color: '#1a1a2e',
        icons: [
          { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
      },
    }),
  ],
  server: {
    allowedHosts: ['chat.dlett.io', 'app.blab.test', 'blab.test'],
    proxy: {
      '/api': {
        target: apiProxyTarget,
        changeOrigin: true,
        ws: true,
        secure: apiProxySecure,
        rewriteWsOrigin: true,
        timeout: 0,
        proxyTimeout: 0,
      },
      '/rtc': {
        target: rtcProxyTarget,
        changeOrigin: true,
        ws: true,
        secure: rtcProxySecure,
        rewriteWsOrigin: true,
        timeout: 0,
        proxyTimeout: 0,
      },
    },
  },
})

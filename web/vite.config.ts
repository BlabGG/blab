import { defineConfig, type UserConfig } from 'vite'
import type { InlineConfig } from 'vitest/node'
import react from '@vitejs/plugin-react'
import { reactRouter } from '@react-router/dev/vite'

const isTest = !!process.env.VITEST;
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8081';
const apiProxySecure = process.env.VITE_API_PROXY_SECURE !== 'false';
const rtcProxyTarget = process.env.VITE_RTC_PROXY_TARGET
  || (process.env.VITE_API_PROXY_TARGET ? apiProxyTarget : 'http://localhost:7880');
const rtcProxySecure = process.env.VITE_RTC_PROXY_SECURE
  ? process.env.VITE_RTC_PROXY_SECURE !== 'false'
  : apiProxySecure;

const config: UserConfig & { test: InlineConfig } = {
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
  preview: {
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
};

// https://vite.dev/config/
export default defineConfig(config)

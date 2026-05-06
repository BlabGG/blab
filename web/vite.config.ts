import { defineConfig, type ConfigEnv, type UserConfig } from 'vite'
import type { InlineConfig } from 'vitest/node'
import react from '@vitejs/plugin-react'
import { reactRouter } from '@react-router/dev/vite'
import { sentryReactRouter, type SentryReactRouterBuildOptions } from '@sentry/react-router'

const isTest = !!process.env.VITEST;
const apiProxyTarget = process.env.VITE_API_PROXY_TARGET || 'http://localhost:8081';
const apiProxySecure = process.env.VITE_API_PROXY_SECURE !== 'false';
const rtcProxyTarget = process.env.VITE_RTC_PROXY_TARGET
  || (process.env.VITE_API_PROXY_TARGET ? apiProxyTarget : 'http://localhost:7880');
const rtcProxySecure = process.env.VITE_RTC_PROXY_SECURE
  ? process.env.VITE_RTC_PROXY_SECURE !== 'false'
  : apiProxySecure;

function sentryBuildConfig(): SentryReactRouterBuildOptions | undefined {
  const authToken = process.env.SENTRY_AUTH_TOKEN;
  const org = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_WEB_PROJECT || process.env.SENTRY_PROJECT;
  if (!authToken || !org || !project) return undefined;

  const environment =
    process.env.SENTRY_ENVIRONMENT ||
    process.env.VITE_SENTRY_ENVIRONMENT ||
    process.env.NODE_ENV ||
    "production";
  const release =
    process.env.SENTRY_RELEASE ||
    process.env.VITE_SENTRY_RELEASE ||
    process.env.GITHUB_SHA;

  return {
    authToken,
    org,
    project,
    telemetry: false,
    reactComponentAnnotation: { enabled: true },
    sourcemaps: {
      filesToDeleteAfterUpload: ["./build/client/**/*.map"],
    },
    release: {
      name: release,
      setCommits: { auto: true },
      deploy: { env: environment },
    },
  };
}

function createConfig(viteEnv: ConfigEnv): UserConfig & {
  test: InlineConfig;
  sentryConfig?: SentryReactRouterBuildOptions;
} {
  const sentryConfig = sentryBuildConfig();

  return {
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
      ...(!isTest && sentryConfig ? [sentryReactRouter(sentryConfig, viteEnv)] : []),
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
    sentryConfig,
  };
}

// https://vite.dev/config/
export default defineConfig(createConfig)

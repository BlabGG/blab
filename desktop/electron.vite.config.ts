import { resolve } from "path";
import { defineConfig } from "electron-vite";
import react from "@vitejs/plugin-react";
import { sentryVitePlugin, type SentryVitePluginOptions } from "@sentry/vite-plugin";

const sentryProject = process.env.SENTRY_DESKTOP_PROJECT || process.env.SENTRY_PROJECT;
const sentryRelease =
  process.env.SENTRY_RELEASE ||
  process.env.VITE_SENTRY_RELEASE ||
  process.env.GITHUB_SHA;
const sentryEnvironment =
  process.env.SENTRY_ENVIRONMENT ||
  process.env.VITE_SENTRY_ENVIRONMENT ||
  process.env.NODE_ENV ||
  "production";
const shouldUploadSourcemaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && sentryProject,
);

function sentryPlugins(dist: string, mapsGlob: string) {
  if (!shouldUploadSourcemaps) return [];

  const options: SentryVitePluginOptions = {
    authToken: process.env.SENTRY_AUTH_TOKEN,
    org: process.env.SENTRY_ORG,
    project: sentryProject!,
    telemetry: false,
    release: {
      name: sentryRelease,
      dist,
      setCommits: { auto: true },
      deploy: { env: sentryEnvironment },
    },
    sourcemaps: {
      filesToDeleteAfterUpload: [mapsGlob],
    },
  };

  return sentryVitePlugin(options);
}

export default defineConfig({
  main: {
    plugins: sentryPlugins("desktop-main", "./out/main/**/*.map"),
    build: {
      sourcemap: shouldUploadSourcemaps ? "hidden" : false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "src/main/index.ts"),
        },
      },
    },
  },
  preload: {
    plugins: sentryPlugins("desktop-preload", "./out/preload/**/*.map"),
    build: {
      sourcemap: shouldUploadSourcemaps ? "hidden" : false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "src/preload/index.ts"),
        },
      },
    },
  },
  renderer: {
    root: resolve(__dirname, "src/renderer"),
    build: {
      sourcemap: shouldUploadSourcemaps ? "hidden" : false,
      rollupOptions: {
        input: {
          index: resolve(__dirname, "src/renderer/index.html"),
        },
      },
    },
    resolve: {
      alias: {
        "@web": resolve(__dirname, "../web/app"),
      },
    },
    plugins: [react(), ...sentryPlugins("desktop-renderer", "./out/renderer/**/*.map")],
    server: {
      port: 5174,
      strictPort: true,
      proxy: {
        "/api": {
          target: "http://localhost:8081",
          changeOrigin: true,
          ws: true,
        },
        "/rtc": {
          target: "http://localhost:7880",
          changeOrigin: true,
          ws: true,
        },
      },
    },
  },
});

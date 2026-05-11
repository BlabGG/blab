import { defineConfig, devices } from '@playwright/test';
import path from 'path';

const CI = !!process.env.CI;
const SERVER_PORT = 8091;
const WEB_PORT = 5179;

const dbPath = path.resolve(__dirname, '.tmp/test.db');

export default defineConfig({
  testDir: './tests',
  globalSetup: './global-setup.ts',
  fullyParallel: false,
  workers: CI ? 1 : 3,
  retries: CI ? 2 : 1,
  reporter: CI ? 'html' : 'list',
  timeout: 30_000,
  expect: {
    timeout: 10_000,
    toHaveScreenshot: {
      animations: 'disabled',
      maxDiffPixelRatio: 0.05,
      pathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}{ext}',
      stylePath: './tests/screenshot.css',
    },
  },

  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },

  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        permissions: ['microphone', 'camera'],
        launchOptions: {
          args: [
            '--use-fake-device-for-media-stream',
            '--use-fake-ui-for-media-stream',
            '--enable-usermedia-screen-capturing',
            '--auto-select-desktop-capture-source=Entire screen',
          ],
        },
      },
    },
  ],

  webServer: [
    {
      command: `mkdir -p ${path.dirname(dbPath)} && DATABASE_PATH=${dbPath} PORT=${SERVER_PORT} RATE_LIMIT=false CGO_ENABLED=1 go run ./cmd/server`,
      cwd: '../server',
      port: SERVER_PORT,
      reuseExistingServer: !CI,
      timeout: 120_000,
    },
    {
      command: `VITE_API_PROXY_TARGET=http://localhost:${SERVER_PORT} npx vite --port ${WEB_PORT} --strictPort`,
      cwd: '../web',
      port: WEB_PORT,
      reuseExistingServer: !CI,
      timeout: 15_000,
    },
  ],
});

import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';
export default defineConfig({
  testDir: './rewards-tests',
  outputDir: '../test-results/rewards',
  workers: 1,
  timeout: 60000,
  use: {
    baseURL: 'http://localhost:5294',
    channel: 'msedge',
    screenshot: 'only-on-failure',
  },
  webServer: {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    command: 'npm run dev:web',
    url: 'http://localhost:5294',
    reuseExistingServer: false,
    env: {
      GOEASE_WEB_PORT: '5294',
      GOEASE_API_PORT: '3094',
      VITE_W3_TEST: 'true',
    },
  },
});

import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
if (!process.env.GOEASE_TEST_DATABASE_URL)
  throw new Error(
    'An explicit local GOEASE_TEST_DATABASE_URL ending in _test is required.',
  );
process.env.GOEASE_WEB_ORIGIN = 'http://localhost:5193';

export default defineConfig({
  testDir: './discovery-tests',
  outputDir: '../test-results/discovery',
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: 'http://localhost:5193',
    channel: 'msedge',
    screenshot: 'only-on-failure',
  },
  webServer: {
    cwd: root,
    command: 'npm run dev:web',
    url: 'http://localhost:5193',
    reuseExistingServer: false,
    env: { GOEASE_WEB_PORT: '5193', GOEASE_API_PORT: '3013' },
  },
});

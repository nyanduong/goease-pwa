import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
const root = fileURLToPath(new URL('..', import.meta.url));
export default defineConfig({
  testDir: './identity-tests',
  outputDir: '../test-results/identity',
  workers: 1,
  use: { baseURL: 'http://localhost:5192', channel: 'msedge' },
  webServer: [
    {
      cwd: root,
      command: 'npx tsx server/test/helpers/browser-server.ts',
      url: 'http://localhost:3012/api/v1/health/db',
      reuseExistingServer: false,
      env: { GOEASE_WEB_ORIGIN: 'http://localhost:5192' },
    },
    {
      cwd: root,
      command: 'npm run dev:web',
      url: 'http://localhost:5192',
      reuseExistingServer: false,
      env: { GOEASE_WEB_PORT: '5192', GOEASE_API_PORT: '3012' },
    },
  ],
});

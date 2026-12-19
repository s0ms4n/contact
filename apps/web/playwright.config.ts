import { defineConfig } from '@playwright/test';

// The suite starts its own API (in-memory database, no art downloads) and web server on spare ports, so it never
// touches a developer's running instance. On a machine without the browser's system libraries, put them on LD_LIBRARY_PATH.
// E2E_API_PORT / E2E_WEB_PORT let a second run (for example a background soak) go alongside the first.
const API = Number(process.env.E2E_API_PORT ?? 3410);
const WEB = Number(process.env.E2E_WEB_PORT ?? 5410);

// E2E_BASE_URL points the suite at a server that is already running (for example a production build on Postgres)
// instead of starting its own.
const EXTERNAL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: EXTERNAL ?? `http://127.0.0.1:${WEB}`,
    viewport: { width: 1360, height: 900 },
    trace: 'retain-on-failure',
  },
  // The account tests need an empty database (the first account becomes the admin), so they run before anything else
  // registers a user.
  projects: [
    { name: 'accounts', testMatch: /auth\.spec\.ts/, use: { browserName: 'chromium' } },
    {
      name: 'chromium',
      testIgnore: /auth\.spec\.ts/,
      dependencies: ['accounts'],
      use: { browserName: 'chromium' },
    },
  ],
  webServer: EXTERNAL
    ? []
    : [
        {
          command: 'npx tsx src/main.ts',
          cwd: '../server',
          port: API,
          reuseExistingServer: false,
          env: {
            PORT: String(API),
            HOST: '127.0.0.1',
            DATABASE_URL: 'memory://',
            CARD_DATA_DIR: '../../data/cards',
            ART_SYNC: 'off',
            ART_DIR: './data/e2e-art',
          },
        },
        {
          command: `npx vite --port ${WEB} --strictPort --bypass-lock`,
          port: WEB,
          reuseExistingServer: false,
          env: { API_URL: `http://127.0.0.1:${API}` },
        },
      ],
});

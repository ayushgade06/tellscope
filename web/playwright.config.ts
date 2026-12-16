import { defineConfig, devices } from '@playwright/test';

// E2E runs against committed synthetic fixtures (scripts/make-fixtures.ts), never GRID data.
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:5180', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /smoke/ },
  ],
  webServer: {
    command: 'npx vite --port 5180 --strictPort --bypass-lock',
    env: { TELLS_FIXTURES: '1' },
    url: 'http://localhost:5180',
    reuseExistingServer: !process.env.CI,
  },
});

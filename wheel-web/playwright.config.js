import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: 4,
  reporter: 'list',
  use: { viewport: { width: 1366, height: 768 }, timezoneId: 'America/New_York' },
  projects: [
    { name: 'app', testIgnore: /smooth/ },
    // Frame timing is only meaningful with the machine to itself.
    { name: 'smooth', testMatch: /smooth/, dependencies: ['app'], fullyParallel: false },
  ],
});

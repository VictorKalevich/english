import { defineConfig, devices } from '@playwright/test';

// Тест администратора закрывает регистрацию: он идёт отдельно, после остальных, чтобы не мешать входу новых тестовых пользователей.
const ADMIN = /admin\.spec\.ts/;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: false,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', testIgnore: ADMIN, use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit-iphone', testIgnore: ADMIN, use: { ...devices['iPhone 15'] } },
    { name: 'admin', testMatch: ADMIN, dependencies: ['chromium', 'webkit-iphone'], use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: 'npx vite dev --port 5173 --strictPort',
    url: 'http://localhost:5173/api/health',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});

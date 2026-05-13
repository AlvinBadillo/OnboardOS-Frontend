import { loadEnvConfig } from '@next/env';
import { defineConfig, devices } from '@playwright/test';
import type { ReporterDescription } from '@playwright/test';

loadEnvConfig(process.cwd());

const baseURL = process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
const performanceReporter: ReporterDescription = [
  './tests/reporters/performance-html-reporter.cjs',
  {
    outputFile: process.env.PERFORMANCE_REPORT_PATH || 'docs/performance-report.html',
    expectedTestCount: 43,
  },
];
const reporter: ReporterDescription[] = process.env.CI
  ? [['html'], ['list'], performanceReporter]
  : [['list'], performanceReporter];
const playwrightDistDir = process.env.PLAYWRIGHT_NEXT_DIST_DIR || '.next-playwright';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  workers: 1,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  retries: process.env.CI ? 2 : 0,
  reporter,
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
      },
    },
  ],
  webServer: process.env.PLAYWRIGHT_SKIP_WEBSERVER === '1'
    ? undefined
    : {
        command: `NEXT_DIST_DIR=${playwrightDistDir} npm run dev`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 120_000,
      },
});

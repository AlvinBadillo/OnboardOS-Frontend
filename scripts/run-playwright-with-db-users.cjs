#!/usr/bin/env node

const { spawn } = require('child_process');
const path = require('path');

const defaults = {
  PLAYWRIGHT_DATABASE_URL:
    'postgres://onboarding:onboarding@localhost:5432/onboarding?sslmode=disable',
  PLAYWRIGHT_API_BASE_URL: 'http://localhost:3000/api/backend',
  PW_MEDIDO_ADMIN_EMAIL: 'seed.admin@local.dev',
  PW_MEDIDO_ADMIN_PASSWORD: 'SeedUser123!',
  PW_CLIENT_ADMIN_EMAIL: 'seed.account.manager@local.dev',
  PW_CLIENT_ADMIN_PASSWORD: 'SeedUser123!',
  PW_MEDIDO_ONBOARDING_MANAGER_EMAIL: 'seed.onboarding.manager@local.dev',
  PW_MEDIDO_ONBOARDING_MANAGER_PASSWORD: 'SeedUser123!',
  PW_CLIENT_MEMBER_EMAIL: 'seed.viewer@local.dev',
  PW_CLIENT_MEMBER_PASSWORD: 'SeedUser123!',
};

const env = { ...defaults, ...process.env };
const playwrightBin = path.join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'playwright.cmd' : 'playwright',
);
const args = ['test', ...process.argv.slice(2)];

const child = spawn(playwrightBin, args, {
  env,
  stdio: 'inherit',
});

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal);
    return;
  }
  process.exit(code ?? 1);
});

child.on('error', (error) => {
  console.error(`Failed to run Playwright: ${error.message}`);
  process.exit(1);
});

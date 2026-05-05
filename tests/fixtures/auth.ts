import type { Page } from '@playwright/test';

const DEV_USER_STORAGE_KEY = 'dev_user_id_header';

const SEEDED_ROLE_DEFAULTS: Record<string, { email: string; password: string }> = {
  admin: {
    email: 'seed.admin@local.dev',
    password: 'SeedUser123!',
  },
  account_manager: {
    email: 'seed.account.manager@local.dev',
    password: 'SeedUser123!',
  },
  onboarding_manager: {
    email: 'seed.onboarding.manager@local.dev',
    password: 'SeedUser123!',
  },
  viewer: {
    email: 'seed.viewer@local.dev',
    password: 'SeedUser123!',
  },
};

export type RoleSession = {
  name: string;
  userId: string;
  goto: (page: Page, path?: string) => Promise<void>;
  prime: (page: Page) => Promise<void>;
};

function defaultWorkspaceForRole(role: string) {
  if (role === 'admin') return '/admin';
  if (role === 'account_manager') return '/account-manager';
  if (role === 'onboarding_manager') return '/onboarding-manager';
  return '/viewers';
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required Playwright env var: ${name}`);
  }
  return value;
}

function optionalEnv(name: string): string {
  return process.env[name]?.trim() || '';
}

async function writeDevUser(page: Page, userId: string) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: DEV_USER_STORAGE_KEY, value: userId },
  );
}

function createRoleSession(name: string, envVar: string, emailEnvVar: string, passwordEnvVar: string): RoleSession {
  const defaults = SEEDED_ROLE_DEFAULTS[name] || { email: '', password: '' };
  const userId = optionalEnv(envVar);
  const email = optionalEnv(emailEnvVar) || defaults.email;
  const password = optionalEnv(passwordEnvVar) || defaults.password;

  async function loginOrPrime(page: Page) {
    if (email && password) {
      await page.goto('/login');
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      await page.getByRole('button', { name: /log in/i }).click();
      return;
    }
    if (!userId) {
      throw new Error(`Missing Playwright credentials for ${name}: set ${emailEnvVar} and ${passwordEnvVar}, or ${envVar} for dev header auth`);
    }
    await writeDevUser(page, userId);
  }

  return {
    name,
    userId,
    async prime(page: Page) {
      await loginOrPrime(page);
    },
    async goto(page: Page, path = defaultWorkspaceForRole(name)) {
      await loginOrPrime(page);
      await page.goto(path);
      if (!email || !password) {
        await page.evaluate(
          ({ key, value }) => {
            window.localStorage.setItem(key, value);
          },
          { key: DEV_USER_STORAGE_KEY, value: userId },
        );
      }
    },
  };
}

export function createAdminSession() {
  return createRoleSession('admin', 'PW_ADMIN_USER_ID', 'PW_ADMIN_EMAIL', 'PW_ADMIN_PASSWORD');
}

export function createAccountManagerSession() {
  return createRoleSession('account_manager', 'PW_ACCOUNT_MANAGER_USER_ID', 'PW_ACCOUNT_MANAGER_EMAIL', 'PW_ACCOUNT_MANAGER_PASSWORD');
}

export function createOnboardingManagerSession() {
  return createRoleSession('onboarding_manager', 'PW_ONBOARDING_MANAGER_USER_ID', 'PW_ONBOARDING_MANAGER_EMAIL', 'PW_ONBOARDING_MANAGER_PASSWORD');
}

export function createViewerSession() {
  return createRoleSession('viewer', 'PW_VIEWER_USER_ID', 'PW_VIEWER_EMAIL', 'PW_VIEWER_PASSWORD');
}

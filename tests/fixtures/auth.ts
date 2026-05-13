import type { Page } from '@playwright/test';

const DEV_USER_STORAGE_KEY = 'dev_user_id_header';

const SEEDED_ROLE_DEFAULTS: Record<string, { email: string; password: string }> = {
  medido_admin: {
    email: 'seed.admin@local.dev',
    password: 'SeedUser123!',
  },
  client_admin: {
    email: 'seed.account.manager@local.dev',
    password: 'SeedUser123!',
  },
  medido_onboarding_manager: {
    email: 'seed.onboarding.manager@local.dev',
    password: 'SeedUser123!',
  },
  client_member: {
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
  if (role === 'medido_admin') return '/admin';
  if (role === 'client_admin') return '/account-manager';
  if (role === 'medido_onboarding_manager') return '/onboarding-manager';
  return '/viewers';
}

type EnvNames = string | string[];

function envLabel(names: EnvNames): string {
  return Array.isArray(names) ? names.join(' or ') : names;
}

function optionalEnv(names: EnvNames): string {
  for (const name of Array.isArray(names) ? names : [names]) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return '';
}

async function writeDevUser(page: Page, userId: string) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: DEV_USER_STORAGE_KEY, value: userId },
  );
}

function createRoleSession(name: string, envVar: EnvNames, emailEnvVar: EnvNames, passwordEnvVar: EnvNames): RoleSession {
  const defaults = SEEDED_ROLE_DEFAULTS[name] || { email: '', password: '' };
  const userId = optionalEnv(envVar);
  const email = optionalEnv(emailEnvVar) || defaults.email;
  const password = optionalEnv(passwordEnvVar) || defaults.password;
  const defaultWorkspace = defaultWorkspaceForRole(name);

  async function loginOrPrime(page: Page, destination = defaultWorkspace) {
    if (email && password) {
      await page.goto(`/login?next=${encodeURIComponent(destination)}`);
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      await Promise.all([
        page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 15_000 }),
        page.getByRole('button', { name: 'Log in' }).click(),
      ]);
      return;
    }
    if (!userId) {
      throw new Error(`Missing Playwright credentials for ${name}: set ${envLabel(emailEnvVar)} and ${envLabel(passwordEnvVar)}, or ${envLabel(envVar)} for dev header auth`);
    }
    await writeDevUser(page, userId);
  }

  return {
    name,
    userId,
    async prime(page: Page) {
      await loginOrPrime(page, defaultWorkspace);
    },
    async goto(page: Page, path = defaultWorkspaceForRole(name)) {
      await loginOrPrime(page, path);
      if (!page.url().includes(path)) {
        await page.goto(path);
      }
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
  return createRoleSession(
    'medido_admin',
    ['PW_MEDIDO_ADMIN_USER_ID', 'PW_ADMIN_USER_ID'],
    ['PW_MEDIDO_ADMIN_EMAIL', 'PW_ADMIN_EMAIL'],
    ['PW_MEDIDO_ADMIN_PASSWORD', 'PW_ADMIN_PASSWORD'],
  );
}

export function createClientAdminSession() {
  return createRoleSession(
    'client_admin',
    ['PW_CLIENT_ADMIN_USER_ID', 'PW_ACCOUNT_MANAGER_USER_ID'],
    ['PW_CLIENT_ADMIN_EMAIL', 'PW_ACCOUNT_MANAGER_EMAIL'],
    ['PW_CLIENT_ADMIN_PASSWORD', 'PW_ACCOUNT_MANAGER_PASSWORD'],
  );
}

export function createMedidoOnboardingManagerSession() {
  return createRoleSession(
    'medido_onboarding_manager',
    ['PW_MEDIDO_ONBOARDING_MANAGER_USER_ID', 'PW_ONBOARDING_MANAGER_USER_ID'],
    ['PW_MEDIDO_ONBOARDING_MANAGER_EMAIL', 'PW_ONBOARDING_MANAGER_EMAIL'],
    ['PW_MEDIDO_ONBOARDING_MANAGER_PASSWORD', 'PW_ONBOARDING_MANAGER_PASSWORD'],
  );
}

export function createClientMemberSession() {
  return createRoleSession(
    'client_member',
    ['PW_CLIENT_MEMBER_USER_ID', 'PW_VIEWER_USER_ID'],
    ['PW_CLIENT_MEMBER_EMAIL', 'PW_VIEWER_EMAIL'],
    ['PW_CLIENT_MEMBER_PASSWORD', 'PW_VIEWER_PASSWORD'],
  );
}

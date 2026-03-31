import type { Page } from '@playwright/test';

const DEV_USER_STORAGE_KEY = 'dev_user_id_header';

export type RoleSession = {
  name: string;
  userId: string;
  goto: (page: Page, path?: string) => Promise<void>;
  prime: (page: Page) => Promise<void>;
};

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required Playwright env var: ${name}`);
  }
  return value;
}

async function writeDevUser(page: Page, userId: string) {
  await page.addInitScript(
    ({ key, value }) => {
      window.localStorage.setItem(key, value);
    },
    { key: DEV_USER_STORAGE_KEY, value: userId },
  );
}

function createRoleSession(name: string, envVar: string): RoleSession {
  const userId = requireEnv(envVar);

  return {
    name,
    userId,
    async prime(page: Page) {
      await writeDevUser(page, userId);
    },
    async goto(page: Page, path = '/admin') {
      await writeDevUser(page, userId);
      await page.goto(path);
      await page.evaluate(
        ({ key, value }) => {
          window.localStorage.setItem(key, value);
        },
        { key: DEV_USER_STORAGE_KEY, value: userId },
      );
    },
  };
}

export function createAdminSession() {
  return createRoleSession('admin', 'PW_ADMIN_USER_ID');
}

export function createAccountManagerSession() {
  return createRoleSession('account_manager', 'PW_ACCOUNT_MANAGER_USER_ID');
}

export function createOnboardingManagerSession() {
  return createRoleSession('onboarding_manager', 'PW_ONBOARDING_MANAGER_USER_ID');
}

export function createViewerSession() {
  return createRoleSession('viewer', 'PW_VIEWER_USER_ID');
}

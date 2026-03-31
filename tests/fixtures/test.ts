import { expect, test as base } from '@playwright/test';

import { ApiHelper } from './api';
import { PlaywrightDataCleaner } from './cleanup';
import {
  type RoleSession,
  createAccountManagerSession,
  createAdminSession,
  createOnboardingManagerSession,
  createViewerSession,
} from './auth';

type Fixtures = {
  api: ApiHelper;
  adminSession: RoleSession;
  accountManagerSession: RoleSession;
  onboardingManagerSession: RoleSession;
  viewerSession: RoleSession;
};

export const test = base.extend<Fixtures>({
  api: async ({ request, baseURL }, use, testInfo) => {
    const fallbackBaseURL = baseURL || process.env.PLAYWRIGHT_BASE_URL || 'http://localhost:3000';
    const apiBaseURL =
      process.env.PLAYWRIGHT_API_BASE_URL ||
      `${fallbackBaseURL.replace(/\/$/, '')}/api/backend`;
    const prefix = [
      'pw-e2e',
      Date.now().toString(36),
      testInfo.parallelIndex.toString(36),
      Math.random().toString(36).slice(2, 8),
    ].join('-');
    const cleaner = new PlaywrightDataCleaner(prefix);
    const helper = new ApiHelper(request, apiBaseURL, prefix, cleaner);

    try {
      await use(helper);
    } finally {
      await helper.cleanup();
    }
  },
  adminSession: async ({}, use) => {
    await use(createAdminSession());
  },
  accountManagerSession: async ({}, use) => {
    await use(createAccountManagerSession());
  },
  onboardingManagerSession: async ({}, use) => {
    await use(createOnboardingManagerSession());
  },
  viewerSession: async ({}, use) => {
    await use(createViewerSession());
  },
});

export { expect };

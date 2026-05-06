import { expect, test } from '../fixtures/test';

const authUser = {
  user_id: '11111111-1111-1111-1111-111111111111',
  name: 'Medido Admin User',
  email: 'admin@example.com',
  is_active: true,
  roles: ['medido_admin'],
  client_id: null,
};

async function mockAnonymousSession(page: import('@playwright/test').Page) {
  await page.route('**/api/backend/auth/me', async (route) => {
    await route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'unauthorized' }),
    });
  });
}

async function mockDashboardRequests(page: import('@playwright/test').Page) {
  const empty = JSON.stringify([]);
  for (const path of ['/clients', '/onboarding-templates', '/phase-templates', '/step-templates']) {
    await page.route(`**/api/backend${path}**`, async (route) => {
      await route.fulfill({ status: 200, contentType: 'application/json', body: empty });
    });
  }
}

test.describe('login and session flow', () => {
  test('blocks protected workspace without a restored session', async ({ page }) => {
    await mockAnonymousSession(page);

    await page.goto('/admin');

    await expect(page.getByText('Log in to continue')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' })).toHaveAttribute('href', /\/login/);
  });

  test('logs in, restores protected workspace access, and logs out', async ({ page }) => {
    await mockDashboardRequests(page);
    await page.route('**/api/backend/auth/me', async (route) => {
      await route.fulfill({
        status: 401,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'unauthorized' }),
      });
    });
    await page.route('**/api/backend/auth/login', async (route) => {
      const body = await route.request().postDataJSON();
      if (body.email !== 'admin@example.com' || body.password !== 'password123') {
        await route.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'invalid credentials' }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'set-cookie': 'onboardos_session=test-session; Path=/; HttpOnly; SameSite=Lax' },
        body: JSON.stringify({ user: authUser, token: 'test-session', expires_at: new Date(Date.now() + 3600_000).toISOString() }),
      });
    });
    await page.route('**/api/backend/auth/logout', async (route) => {
      await route.fulfill({
        status: 204,
        headers: { 'set-cookie': 'onboardos_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' },
      });
    });

    await page.goto('/login?next=%2Fadmin');
    await page.getByLabel('Email').fill('admin@example.com');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: /log in/i }).click();

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Medido Admin' })).toBeVisible();
    await expect(page.getByText('admin@example.com')).toBeVisible();
    await expect(page.getByRole('link', { name: /Medido Admin user/i })).toBeVisible();

    await page.getByRole('link', { name: /Medido Admin user/i }).click();
    await expect(page).toHaveURL(/\/admin\/profile$/);
    await expect(page.getByRole('heading', { name: 'Medido Admin User' })).toBeVisible();

    await page.getByRole('button', { name: /^log out$/i }).click();
    await expect(page.getByRole('heading', { name: 'Confirm logout' })).toBeVisible();
    await page.getByRole('button', { name: /yes, log out/i }).click();

    await expect(page).toHaveURL(/\/login/);
  });
});

import { expect, test } from '../fixtures/test';

test.describe('smoke and access control', () => {
  test('blocks protected routes when no session is restored', async ({ page }) => {
    await page.goto('/admin');

    await expect(page.getByText('Log in to continue')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  });

  test('redirects root to /login for anonymous users', async ({ page }) => {
    await page.goto('/');

    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole('heading', { name: 'Onboarding Workspace' })).toBeVisible();
  });

  test('loads the admin workspace after login for a Medido Admin user', async ({
    page,
    adminSession,
  }) => {
    await adminSession.goto(page, '/');

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Medido Admin' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Dashboard/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Users/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /profile/i })).toBeVisible();
  });

  test('loads the client admin workspace after login for a Client Admin user', async ({
    page,
    clientAdminSession,
  }) => {
    await clientAdminSession.goto(page, '/');

    await expect(page).toHaveURL(/\/account-manager$/);
    await expect(page.getByRole('heading', { name: 'Client Admin' }).first()).toBeVisible();
    await expect(page.getByText('Client Workspace')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Onboarding Instance' })).toBeVisible();
    await expect(page.getByText('Placeholder workspace for Client Admin accounts')).toHaveCount(0);
  });

  test('loads the Medido Onboarding Manager workspace after login for a Medido Onboarding Manager user', async ({
    page,
    medidoOnboardingManagerSession,
  }) => {
    await medidoOnboardingManagerSession.goto(page, '/');

    await expect(page).toHaveURL(/\/onboarding-manager$/);
    await expect(page.getByRole('heading', { name: 'Medido Onboarding Manager' }).first()).toBeVisible();
    await expect(page.getByText(/active\/in progress onboarding work/i)).toBeVisible();
  });

  test('loads the Client Member workspace after login for a Client Member user', async ({
    page,
    clientMemberSession,
  }) => {
    await clientMemberSession.goto(page, '/');

    await expect(page).toHaveURL(/\/viewers$/);
    await expect(page.getByRole('heading', { name: 'Client Member' }).first()).toBeVisible();
    await expect(page.getByText('Client Workspace')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Onboarding Instance' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Assign Owner' })).toHaveCount(0);
  });

  test('opens the Client Member profile page from the workspace header', async ({
    page,
    clientMemberSession,
  }) => {
    await clientMemberSession.goto(page, '/viewers');

    await page.getByRole('link', { name: /profile/i }).click();

    await expect(page).toHaveURL(/\/viewers\/profile$/);
    await expect(page.getByRole('heading', { name: /seed client member/i })).toBeVisible();
  });

  test('shows an access denied page for Client Admin users on Medido Onboarding Manager routes', async ({
    page,
    clientAdminSession,
  }) => {
    await clientAdminSession.goto(page, '/onboarding-manager');

    await expect(page).toHaveURL(/\/access-denied(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'You do not have permission to open this workspace.' })).toBeVisible();
  });

  test('shows an access denied page for Client Member sessions on admin routes', async ({
    page,
    clientMemberSession,
  }) => {
    await clientMemberSession.goto(page, '/admin/users');

    await expect(page).toHaveURL(/\/access-denied(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'You do not have permission to open this workspace.' })).toBeVisible();
  });
});

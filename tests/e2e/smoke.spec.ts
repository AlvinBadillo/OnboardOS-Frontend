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

  test('loads the admin workspace after login for an admin user', async ({
    page,
    adminSession,
  }) => {
    await adminSession.goto(page, '/');

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Onboarding Admin' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Dashboard/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Users/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /profile/i })).toBeVisible();
  });

  test('loads the account manager workspace after login for an account manager user', async ({
    page,
    accountManagerSession,
  }) => {
    await accountManagerSession.goto(page, '/');

    await expect(page).toHaveURL(/\/account-manager$/);
    await expect(page.getByRole('heading', { name: 'Account Manager' }).first()).toBeVisible();
  });

  test('loads the onboarding manager workspace after login for an onboarding manager user', async ({
    page,
    onboardingManagerSession,
  }) => {
    await onboardingManagerSession.goto(page, '/');

    await expect(page).toHaveURL(/\/onboarding-manager$/);
    await expect(page.getByRole('heading', { name: 'Onboarding Manager' })).toBeVisible();
    await expect(page.getByText(/active\/in progress onboarding work/i)).toBeVisible();
  });

  test('loads the viewer workspace after login for a viewer user', async ({
    page,
    viewerSession,
  }) => {
    await viewerSession.goto(page, '/');

    await expect(page).toHaveURL(/\/viewers$/);
    await expect(page.getByRole('heading', { name: 'Viewer' }).first()).toBeVisible();
  });

  test('opens the viewer profile page from the workspace header', async ({
    page,
    viewerSession,
  }) => {
    await viewerSession.goto(page, '/viewers');

    await page.getByRole('link', { name: /profile/i }).click();

    await expect(page).toHaveURL(/\/viewers\/profile$/);
    await expect(page.getByRole('heading', { name: /seed viewer/i })).toBeVisible();
  });

  test('shows an access denied page for account managers on onboarding manager routes', async ({
    page,
    accountManagerSession,
  }) => {
    await accountManagerSession.goto(page, '/onboarding-manager');

    await expect(page).toHaveURL(/\/access-denied(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'You do not have permission to open this workspace.' })).toBeVisible();
  });

  test('shows an access denied page for viewer sessions on admin routes', async ({
    page,
    viewerSession,
  }) => {
    await viewerSession.goto(page, '/admin/users');

    await expect(page).toHaveURL(/\/access-denied(\?.*)?$/);
    await expect(page.getByRole('heading', { name: 'You do not have permission to open this workspace.' })).toBeVisible();
  });
});

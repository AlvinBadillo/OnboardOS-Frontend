import { expect, test } from '../fixtures/test';

test.describe('smoke and access control', () => {
  test('blocks protected routes when no dev user header is stored', async ({ page }) => {
    await page.goto('/admin');

    await expect(page.getByText('Set a user ID to continue')).toBeVisible();
    await expect(page.getByText('Add a valid UUID in the top-right field.')).toBeVisible();
  });

  test('redirects root to /admin and loads admin navigation for an admin user', async ({
    page,
    adminSession,
  }) => {
    await adminSession.goto(page, '/');

    await expect(page).toHaveURL(/\/admin$/);
    await expect(page.getByRole('heading', { name: 'Onboarding Workspace' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Dashboard/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Users/i })).toBeVisible();
    await expect(page.getByText('Working User ID')).toBeVisible();
  });

  test('surfaces forbidden backend responses for a viewer session', async ({
    page,
    viewerSession,
  }) => {
    await viewerSession.goto(page, '/admin/users');

    await expect(page.getByRole('heading', { name: 'Users' })).toBeVisible();
    await expect(page.getByRole('status')).toContainText('Insufficient permissions');
  });
});

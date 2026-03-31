import { expect, test } from '../fixtures/test';

test.describe('users workspace', () => {
  test('creates a user, supports search, and shows duplicate conflict feedback', async ({
    page,
    adminSession,
    api,
  }) => {
    const email = `${api.uniqueName('pw-user')}@local.dev`;
    const name = api.uniqueName('user');
    const createUserCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Create User' }) });
    const userDirectoryCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'User Directory' }) });

    await adminSession.goto(page, '/admin/users');
    await page.getByRole('button', { name: 'New User' }).click();

    await createUserCard.getByLabel('Name *', { exact: true }).fill(name);
    await createUserCard.getByLabel('Email *').fill(email);
    await createUserCard.getByLabel('Roles (comma-separated)').fill('viewer, onboarding_manager');
    await createUserCard.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByRole('status')).toContainText('User created');

    await page.getByPlaceholder('Search users by name or email').fill(email);
    await expect(userDirectoryCard.locator('.list-row').filter({ hasText: email }).first()).toBeVisible();

    await page.getByRole('button', { name: 'New User' }).click();
    await createUserCard.getByLabel('Name *', { exact: true }).fill(name);
    await createUserCard.getByLabel('Email *').fill(email);
    await createUserCard.getByLabel('Roles (comma-separated)').fill('viewer');
    await createUserCard.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByRole('status')).toContainText('User already exists');
  });

  test('shows validation feedback for invalid role input', async ({ page, adminSession, api }) => {
    const createUserCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Create User' }) });

    await adminSession.goto(page, '/admin/users');
    await page.getByRole('button', { name: 'New User' }).click();

    await createUserCard.getByLabel('Name *', { exact: true }).fill(api.uniqueName('broken-user'));
    await createUserCard.getByLabel('Email *').fill(`${api.uniqueName('broken-user')}@local.dev`);
    await createUserCard.getByLabel('Roles (comma-separated)').fill('viewer, not_a_real_role');
    await createUserCard.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByRole('status')).toContainText('Validation failed');
  });
});

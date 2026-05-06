import { expect, test } from '../fixtures/test';

type User = {
  user_id: string;
  name: string;
  email: string;
  is_active: boolean;
  roles: string[];
};

type Client = {
  client_id: string;
  name: string;
};

type OnboardingTemplate = {
  template_id: string;
  name: string;
};

type StepInstance = {
  step_instance_id: string;
  owner_user_id?: string | null;
};

type OnboardingInstance = {
  instance_id: string;
  phases: Array<{
    steps: StepInstance[];
  }>;
};

type OnboardingInstanceResponse = {
  onboarding_instance: OnboardingInstance;
};

function userDirectoryCard(page: import('@playwright/test').Page) {
  return page
    .locator('article.card')
    .filter({ has: page.getByRole('heading', { name: 'User Directory' }) });
}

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
    await createUserCard.getByLabel('Roles (comma-separated)').fill('client_member, medido_onboarding_manager');
    await createUserCard.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByRole('status')).toContainText('User created');

    await page.getByPlaceholder('Search users by name or email').fill(email);
    await expect(userDirectoryCard.locator('.list-row').filter({ hasText: email }).first()).toBeVisible();

    await page.getByRole('button', { name: 'New User' }).click();
    await createUserCard.getByLabel('Name *', { exact: true }).fill(name);
    await createUserCard.getByLabel('Email *').fill(email);
    await createUserCard.getByLabel('Roles (comma-separated)').fill('client_member');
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
    await createUserCard.getByLabel('Roles (comma-separated)').fill('client_member, not_a_real_role');
    await createUserCard.getByRole('button', { name: 'Create User' }).click();

    await expect(page.getByRole('status')).toContainText('Validation failed');
  });

  test('edits roles and deactivates/reactivates a user from the directory', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const email = `${api.uniqueName('role-edit-user')}@local.dev`;
    const managedUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('role-edit-user'),
        email,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });
    const directory = userDirectoryCard(page);

    await adminSession.goto(page, '/admin/users');
    await page.getByPlaceholder('Search users by name or email').fill(email);

    const row = directory.locator('.list-row').filter({ hasText: email }).first();
    await expect(row).toContainText('roles: client_member');

    await row.getByRole('button', { name: 'Edit Roles' }).click();
    const editDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Edit Roles' }),
    });
    await editDialog.getByLabel('Roles (comma-separated)').fill('client_member, medido_onboarding_manager');
    await editDialog.getByRole('button', { name: 'Save Roles' }).click();
    await expect(page.getByRole('status')).toContainText('Roles updated');
    await expect(row).toContainText('medido_onboarding_manager');

    await row.getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByRole('status')).toContainText('User deactivated');
    await expect(row).toContainText('inactive');

    await row.getByRole('button', { name: 'Reactivate' }).click();
    await expect(page.getByRole('status')).toContainText('User reactivated');
    await expect(row).toContainText('active');

    const refreshed = await adminApi.get<User>(`/users/${managedUser.user_id}`);
    expect(refreshed.is_active).toBe(true);
    expect(refreshed.roles).toContain('medido_onboarding_manager');
  });

  test('requires ownership transfer before deactivating a user with active work', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const sourceUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('transfer-source'),
        email: `${api.uniqueName('transfer-source')}@local.dev`,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });
    const targetUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('transfer-target'),
        email: `${api.uniqueName('transfer-target')}@local.dev`,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });
    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('transfer-template'),
        status: 'published',
        phases: [
          {
            name: 'Transfer Phase',
            tasks: [{ name: 'Owned Transfer Task', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('transfer-client'),
        business_email: `${api.uniqueName('transfer-client')}@local.dev`,
        primary_contact_name: 'Transfer Contact',
        primary_contact_email: `${api.uniqueName('transfer-contact')}@local.dev`,
        phone_number: '+1 787 555 0888',
        country_region: 'PR',
        status: 'draft',
      },
      expectedStatus: 201,
    });
    const instance = await adminApi.post<OnboardingInstance>('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
        status: 'active',
        responsibility: 'client',
      },
      expectedStatus: 201,
    });
    const step = instance.phases[0].steps[0];
    await adminApi.patch<StepInstance>(`/step-instances/${step.step_instance_id}/owner`, {
      body: {
        owner_user_id: sourceUser.user_id,
        reason: 'Playwright active ownership setup',
      },
    });

    const directory = userDirectoryCard(page);
    await adminSession.goto(page, '/admin/users');
    await page.getByPlaceholder('Search users by name or email').fill(sourceUser.email);
    const row = directory.locator('.list-row').filter({ hasText: sourceUser.email }).first();

    await row.getByRole('button', { name: 'Deactivate' }).click();
    await expect(page.getByRole('status')).toContainText('Transfer required');

    const transferDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Transfer Active Work' }),
    });
    await expect(transferDialog).toContainText('active tasks');
    await expect(transferDialog).toContainText('1');
    await transferDialog.getByLabel('Transfer to active user').selectOption(targetUser.user_id);
    await transferDialog.getByRole('button', { name: 'Transfer and Deactivate' }).click();

    await expect(page.getByRole('status')).toContainText('User deactivated');
    await expect(row).toContainText('inactive');

    const refreshedSource = await adminApi.get<User>(`/users/${sourceUser.user_id}`);
    expect(refreshedSource.is_active).toBe(false);

    const refreshedInstance = await adminApi.get<OnboardingInstanceResponse>(`/onboarding-instances/${instance.instance_id}`);
    const transferredStep = refreshedInstance.onboarding_instance.phases[0].steps[0];
    expect(transferredStep.owner_user_id).toBe(targetUser.user_id);
  });

  test('blocks inactive users from logging in', async ({ page, api }) => {
    const adminApi = await api.forRole('medido_admin');
    const password = 'InactiveUser123!';
    const inactiveUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('inactive-login-user'),
        email: `${api.uniqueName('inactive-login-user')}@local.dev`,
        password,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });
    await adminApi.patch<User>(`/users/${inactiveUser.user_id}/lifecycle`, {
      body: { is_active: false },
    });

    await page.goto('/login');
    await page.getByLabel('Email').fill(inactiveUser.email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('button', { name: /log in/i }).click();

    await expect(page.getByText('Invalid email or password.')).toBeVisible();
  });
});

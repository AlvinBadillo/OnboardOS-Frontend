import { expect, test } from '../fixtures/test';

type User = {
  user_id: string;
  name: string;
  email: string;
  is_active: boolean;
  roles: string[];
  client_id?: string | null;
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

function createUserDialog(page: import('@playwright/test').Page) {
  return page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Create User' }),
  });
}

async function createUserFromDialog(
  page: import('@playwright/test').Page,
  input: { name: string; email: string; userType: string; expectClose?: boolean },
) {
  const dialog = createUserDialog(page);
  await dialog.getByLabel('Name *', { exact: true }).fill(input.name);
  await dialog.getByLabel('Email *').fill(input.email);
  await dialog.getByLabel('User Type').selectOption(input.userType);
  const clientSelect = dialog.getByLabel('Client *');
  if (await clientSelect.isVisible().catch(() => false)) {
    await expect.poll(() => clientSelect.locator('option').count()).toBeGreaterThan(1);
    await clientSelect.selectOption({ index: 1 });
  }
  await dialog.getByRole('button', { name: 'Create User' }).click();
  if (input.expectClose !== false) {
    await expect(dialog).toBeHidden();
  }
}

test.describe('users workspace', () => {
  test('creates a user, supports search, and shows duplicate conflict feedback', async ({
    page,
    adminSession,
    api,
  }) => {
    const email = `${api.uniqueName('pw-user')}@local.dev`;
    const name = api.uniqueName('user');
    const userDirectoryCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'User Directory' }) });

    await adminSession.goto(page, '/admin/users');
    await page.getByRole('button', { name: 'New User' }).click();
    await createUserFromDialog(page, { name, email, userType: 'medido_onboarding_manager' });

    await expect(page.getByRole('status')).toContainText('User created');

    await page.getByPlaceholder('Search users by name or email').fill(email);
    await expect(userDirectoryCard.locator('.list-row').filter({ hasText: email }).first()).toBeVisible();

    await page.getByRole('button', { name: 'New User' }).click();
    await createUserFromDialog(page, { name, email, userType: 'client_member', expectClose: false });

    await expect(page.getByRole('status')).toContainText('User already exists');
  });

  test('admin create user type dropdown includes all user types', async ({ page, adminSession }) => {
    await adminSession.goto(page, '/admin/users');
    await page.getByRole('button', { name: 'New User' }).click();

    const userType = createUserDialog(page).getByLabel('User Type');
    await expect(userType.locator('option')).toHaveText([
      'Medido Admin',
      'Medido Onboarding Manager',
      'Client Admin',
      'Client Member',
    ]);
  });

  test('admin can create all user types from the dropdown', async ({ page, adminSession, api }) => {
    const adminApi = await api.forRole('medido_admin');
    const cases = [
      { role: 'medido_admin', label: 'admin-role' },
      { role: 'medido_onboarding_manager', label: 'manager-role' },
      { role: 'client_admin', label: 'client-admin-role' },
      { role: 'client_member', label: 'client-member-role' },
    ];

    await adminSession.goto(page, '/admin/users');

    for (const item of cases) {
      const name = api.uniqueName(item.label);
      const email = `${api.uniqueName(item.label)}@local.dev`;
      await page.getByRole('button', { name: 'New User' }).click();
      await createUserFromDialog(page, { name, email, userType: item.role });
      await expect(page.getByRole('status')).toContainText('User created');

      const created = (await adminApi.get<User[]>('/users', {
        query: { search: email, limit: 10, offset: 0 },
      }))[0];
      expect(created.roles).toEqual([item.role]);
    }
  });

  test('onboarding manager can create non-admin user types but not admins', async ({
    page,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const cases = [
      { role: 'medido_onboarding_manager', label: 'manager-created-manager' },
      { role: 'client_admin', label: 'manager-created-client-admin' },
      { role: 'client_member', label: 'manager-created-client-member' },
    ];

    await medidoOnboardingManagerSession.goto(page, '/onboarding-manager/users');
    await page.getByRole('button', { name: 'New User' }).click();

    const userType = createUserDialog(page).getByLabel('User Type');
    await expect(userType.locator('option')).toHaveText([
      'Medido Onboarding Manager',
      'Client Admin',
      'Client Member',
    ]);
    await createUserDialog(page).getByRole('button', { name: 'Close' }).click();

    for (const item of cases) {
      const name = api.uniqueName(item.label);
      const email = `${api.uniqueName(item.label)}@local.dev`;
      await page.getByRole('button', { name: 'New User' }).click();
      await createUserFromDialog(page, { name, email, userType: item.role });
      await expect(page.getByRole('status')).toContainText('User created');

      const created = (await managerApi.get<User[]>('/users', {
        query: { search: email, limit: 10, offset: 0 },
      }))[0];
      expect(created.roles).toEqual([item.role]);
    }

    await managerApi.post<User>('/users', {
      body: {
        name: api.uniqueName('manager-blocked-admin'),
        email: `${api.uniqueName('manager-blocked-admin')}@local.dev`,
        password: 'PlaywrightUser123!',
        roles: ['medido_admin'],
        is_active: true,
      },
      expectedStatus: 403,
    });
  });

  test('onboarding manager can view user details without edit controls', async ({
    page,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const client = await managerApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('manager-user-detail-client'),
        business_email: `${api.uniqueName('manager-user-detail-client')}@local.dev`,
        primary_contact_name: 'Manager User Detail Contact',
        primary_contact_email: `${api.uniqueName('manager-user-detail-contact')}@local.dev`,
        phone_number: '+1 787 555 0222',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    const managedUser = await managerApi.post<User>('/users', {
      body: {
        name: api.uniqueName('manager-user-detail'),
        email: `${api.uniqueName('manager-user-detail')}@local.dev`,
        password: 'PlaywrightUser123!',
        roles: ['client_member'],
        client_id: client.client_id,
        is_active: true,
      },
      expectedStatus: 201,
    });

    await medidoOnboardingManagerSession.goto(page, '/onboarding-manager/users');
    await page.getByPlaceholder('Search users by name or email').fill(managedUser.email);
    const row = userDirectoryCard(page).locator('.list-row').filter({ hasText: managedUser.email }).first();
    await row.getByRole('link', { name: new RegExp(managedUser.name) }).click();

    await expect(page).toHaveURL(new RegExp(`/onboarding-manager/users/${managedUser.user_id}`));
    await expect(page.getByRole('heading', { name: managedUser.name })).toBeVisible();
    await expect(page.getByText(managedUser.email).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Edit User' })).toHaveCount(0);
    await expect(page.getByText('Edit Access: View only')).toBeVisible();
  });

  test('edits a user and deactivates/reactivates from the directory', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const email = `${api.uniqueName('role-edit-user')}@local.dev`;
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('role-edit-client'),
        business_email: `${api.uniqueName('role-edit-client')}@local.dev`,
        primary_contact_name: 'Role Edit Contact',
        primary_contact_email: `${api.uniqueName('role-edit-contact')}@local.dev`,
        phone_number: '+1 787 555 0333',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    const managedUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('role-edit-user'),
        email,
        password: 'PlaywrightUser123!',
        roles: ['client_member'],
        client_id: client.client_id,
        is_active: true,
      },
      expectedStatus: 201,
    });
    const directory = userDirectoryCard(page);

    await adminSession.goto(page, '/admin/users');
    await page.getByPlaceholder('Search users by name or email').fill(email);

    const row = directory.locator('.list-row').filter({ hasText: email }).first();
    await expect(row).toContainText('roles: client_member');

    await row.getByRole('button', { name: 'Edit' }).click();
    const editDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Edit User' }),
    });
    await expect(editDialog.getByLabel('Name *')).toHaveValue(managedUser.name);
    await expect(editDialog.getByLabel('Email *')).toHaveValue(email);
    const editUserType = editDialog.getByLabel('User Type');
    await expect(editUserType.locator('option')).toHaveText([
      'Medido Admin',
      'Medido Onboarding Manager',
      'Client Admin',
      'Client Member',
    ]);
    await editUserType.selectOption('medido_onboarding_manager');
    await editDialog.getByLabel('Reason').fill('Playwright directory update');
    await editDialog.getByRole('button', { name: 'Save User' }).click();
    await expect(page.getByRole('status')).toContainText('User updated');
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

  test('admin edits full user details and deletes a user from detail page', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const originalEmail = `${api.uniqueName('detail-edit-user')}@local.dev`;
    const updatedEmail = `${api.uniqueName('detail-edit-updated')}@local.dev`;
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('detail-edit-client'),
        business_email: `${api.uniqueName('detail-edit-client')}@local.dev`,
        primary_contact_name: 'Detail Edit Contact',
        primary_contact_email: `${api.uniqueName('detail-edit-contact')}@local.dev`,
        phone_number: '+1 787 555 0771',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    const managedUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('detail-edit-user'),
        email: originalEmail,
        password: 'PlaywrightUser123!',
        roles: ['client_member'],
        client_id: client.client_id,
        is_active: true,
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/users/${managedUser.user_id}`);
    await page.getByRole('button', { name: 'Edit User' }).click();
    const dialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Edit User' }),
    });
    await dialog.getByLabel('Name *').fill('Updated Detail User');
    await dialog.getByLabel('Email *').fill(updatedEmail);
    await dialog.getByLabel('Password').fill('UpdatedUser123!');
    await dialog.getByRole('button', { name: 'Medido Onboarding Manager' }).click();
    await dialog.getByLabel('Active user').uncheck();
    await dialog.getByLabel('Reason').fill('Playwright full detail update');
    await dialog.getByRole('button', { name: 'Save User' }).click();
    await expect(page.getByRole('status')).toContainText('User updated');
    await expect(page.getByRole('heading', { name: 'Updated Detail User' })).toBeVisible();
    await expect(page.getByText(updatedEmail).first()).toBeVisible();
    await expect(page.getByText('User Type: medido_onboarding_manager')).toBeVisible();
    await expect(page.getByText('Status: Inactive')).toBeVisible();

    const refreshed = await adminApi.get<User>(`/users/${managedUser.user_id}`);
    expect(refreshed.name).toBe('Updated Detail User');
    expect(refreshed.email).toBe(updatedEmail);
    expect(refreshed.roles).toEqual(['medido_onboarding_manager']);
    expect(refreshed.client_id).toBeNull();
    expect(refreshed.is_active).toBe(false);

    await page.getByRole('button', { name: 'Edit User' }).click();
    page.once('dialog', (dialogBox) => dialogBox.accept());
    await page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Edit User' }),
    }).getByRole('button', { name: 'Delete User' }).click();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await adminApi.get(`/users/${managedUser.user_id}`, { expectedStatus: 404 });
  });

  test('requires ownership transfer before deactivating a user with active work', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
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
    const sourceUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('transfer-source'),
        email: `${api.uniqueName('transfer-source')}@local.dev`,
        password: 'PlaywrightUser123!',
        roles: ['client_member'],
        client_id: client.client_id,
        is_active: true,
      },
      expectedStatus: 201,
    });
    const targetUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('transfer-target'),
        email: `${api.uniqueName('transfer-target')}@local.dev`,
        password: 'PlaywrightUser123!',
        roles: ['client_member'],
        client_id: client.client_id,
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
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('inactive-login-client'),
        business_email: `${api.uniqueName('inactive-login-client')}@local.dev`,
        primary_contact_name: 'Inactive Contact',
        primary_contact_email: `${api.uniqueName('inactive-login-contact')}@local.dev`,
        phone_number: '+1 787 555 0990',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    const inactiveUser = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('inactive-login-user'),
        email: `${api.uniqueName('inactive-login-user')}@local.dev`,
        password,
        roles: ['client_member'],
        client_id: client.client_id,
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

import { expect, test } from '../fixtures/test';

type OnboardingTemplate = {
  template_id: string;
};

type Client = {
  client_id: string;
};

test.describe('Medido Onboarding Manager workspace controls', () => {
  test('manages step owner, status, and blockers from the manager client workspace', async ({
    page,
    api,
    medidoOnboardingManagerSession,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const managerApi = await api.forRole('medido_onboarding_manager');

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('mgr-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [
              {
                name: 'Manager Step',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('mgr-client'),
        business_email: `${api.uniqueName('mgr-client')}@local.dev`,
        primary_contact_name: 'Manager Contact',
        primary_contact_email: `${api.uniqueName('mgr-contact')}@local.dev`,
        phone_number: '+1 787 555 0999',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });

    await adminApi.post('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
      },
      expectedStatus: 201,
    });

    await medidoOnboardingManagerSession.goto(page, `/onboarding-manager/clients/${client.client_id}`);
    await expect(page.getByRole('heading', { name: /onboarding manager/i })).toBeVisible();

    const stepRow = page.locator('.list-row').filter({ has: page.getByRole('button', { name: 'Assign Owner' }) }).first();
    await stepRow.locator('select').first().selectOption('in_progress');
    await stepRow.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Task status updated');

    await stepRow.getByPlaceholder('owner_user_id').fill(managerApi.userId);
    await stepRow.getByRole('button', { name: 'Assign Owner' }).click();
    await expect(page.getByRole('status')).toContainText('Task owner assigned');

    await stepRow.getByRole('button', { name: /View Blockers/i }).click();
    await page.getByPlaceholder('blocker title').fill(api.uniqueName('mgr-blocker'));
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');

    await page.locator('select').filter({ has: page.locator('option[value=\"resolved\"]') }).last().selectOption('resolved');
    await page.getByPlaceholder('resolution notes').first().fill('Resolved by Medido Onboarding Manager');
    await page.getByRole('button', { name: 'Update Blocker' }).first().click();
    await expect(page.getByRole('status')).toContainText('Blocker status updated');
  });

  test('surfaces backend 403 clearly for manager mutations', async ({
    page,
    api,
    medidoOnboardingManagerSession,
  }) => {
    const adminApi = await api.forRole('medido_admin');

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('mgr-403-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [{ name: 'Guarded Step', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });

    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('mgr-403-client'),
        business_email: `${api.uniqueName('mgr-403-client')}@local.dev`,
        primary_contact_name: 'Manager Guard',
        primary_contact_email: `${api.uniqueName('mgr-403-contact')}@local.dev`,
        phone_number: '+1 787 555 0888',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });

    await adminApi.post('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
      },
      expectedStatus: 201,
    });

    await medidoOnboardingManagerSession.goto(page, `/onboarding-manager/clients/${client.client_id}`);
    await page.route('**/api/backend/step-instances/*/status', async (route) => {
      await route.fulfill({
        status: 403,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'insufficient permissions' }),
      });
    });

    const stepRow = page.locator('.list-row').filter({ has: page.getByRole('button', { name: 'Assign Owner' }) }).first();
    await stepRow.locator('select').first().selectOption('in_progress');
    await stepRow.getByRole('button', { name: 'Update Status' }).click();

    await expect(page.getByRole('status')).toContainText('Insufficient permissions');
  });
});

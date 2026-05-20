import { expect, test } from '../fixtures/test';

type ClientResponse = {
  client_id: string;
  name: string;
};

type OnboardingListItem = {
  instance_id: string;
  client_id: string;
};

function clientPayload(name: string, email: string) {
  const contactToken = email.split('@')[0];
  return {
    name,
    business_email: email,
    primary_contact_name: 'Primary Contact',
    primary_contact_email: `${contactToken}.contact@local.dev`,
    phone_number: '+1 787 555 0101',
    country_region: 'PR',
    status: 'draft',
  };
}

test.describe('clients workspace', () => {
  test('creates a client, shows duplicate warning, and opens details', async ({
    page,
    adminSession,
    api,
  }) => {
    await page.setViewportSize({ width: 1280, height: 520 });

    const name = api.uniqueName('client');
    const email = `${api.uniqueName('pw-client')}@local.dev`;
    const ownerEmail = `${api.uniqueName('pw-client-owner')}@local.dev`;
    const createClientCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Create Client' }) });
    const createClientModal = page
      .locator('.modal-root')
      .filter({ has: page.getByRole('heading', { name: 'Create Client' }) });

    await adminSession.goto(page, '/admin/clients');
    await page.getByRole('button', { name: 'New Client' }).click();

    await expect(createClientModal).toBeVisible();
    await expect(createClientCard.getByLabel('Notes')).not.toBeInViewport();
    const clientModalBox = await createClientCard.boundingBox();
    expect(clientModalBox).toBeTruthy();
    await page.mouse.move(
      (clientModalBox?.x || 0) + 120,
      Math.max((clientModalBox?.y || 0) + 80, 220),
    );
    await page.mouse.wheel(0, 1200);
    await expect(createClientCard.getByLabel('Notes')).toBeInViewport();

    await createClientCard.getByLabel('Name *', { exact: true }).fill(name);
    await createClientCard.getByLabel('Business Email *').fill(email);
    await createClientCard.getByLabel('Primary Contact Name *').fill('Jane Contact');
    await createClientCard.getByLabel('Primary Contact Email *').fill(ownerEmail);
    await createClientCard.getByLabel('Phone Number *').fill('+1 787 555 0123');
    await createClientCard.getByLabel('Country / Region *').fill('PR');
    await createClientCard.getByLabel('Notes').fill('Created through scrollable modal');
    await createClientCard.getByRole('button', { name: 'Create Client' }).click();

    await expect(page.getByRole('status')).toContainText('Client created');

    await page.getByPlaceholder('Search clients by name').fill(name);
    await expect(page.locator('.list-row').filter({ hasText: name }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Details' }).first().click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    await page.getByRole('button', { name: 'Show Details' }).click();
    await expect(page.getByText(email)).toBeVisible();

    const duplicateWarningEmail = `${api.uniqueName('pw-client-warning')}@local.dev`;
    const duplicateWarningOwnerEmail = `${api.uniqueName('pw-client-warning-owner')}@local.dev`;

    await page.goto('/admin/clients');
    await page.getByRole('button', { name: 'New Client' }).click();
    await createClientCard.getByLabel('Name *', { exact: true }).fill(name);
    await createClientCard.getByLabel('Business Email *').fill(duplicateWarningEmail);
    await createClientCard.getByLabel('Primary Contact Name *').fill('Jane Contact');
    await createClientCard.getByLabel('Primary Contact Email *').fill(duplicateWarningOwnerEmail);
    await createClientCard.getByLabel('Phone Number *').fill('+1 787 555 0123');
    await createClientCard.getByLabel('Country / Region *').fill('PR');
    await createClientCard.getByRole('button', { name: 'Create Client' }).click();

    await expect(page.getByRole('status')).toContainText('Duplicate warning');
    await createClientCard.getByRole('button', { name: 'Create anyway' }).click();
    await expect(page.getByRole('status')).toContainText('Conflict');
  });

  test('loads a seeded client detail from dashboard navigation', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const name = api.uniqueName('dashboard-client');
    const email = `${api.uniqueName('dashboard-client')}@local.dev`;
    const created = await adminApi.post<ClientResponse>('/clients', {
      body: clientPayload(name, email),
      expectedStatus: 201,
    });

    await adminSession.goto(page, '/admin');
    await page.getByRole('link', { name: 'View Clients' }).first().click();
    await page.getByPlaceholder('Search clients by name').fill(name);
    await page.getByRole('link', { name: 'Details' }).first().click();

    await expect(page).toHaveURL(new RegExp(`/admin/clients/${created.client_id}$`));
    await expect(page.getByRole('heading', { name })).toBeVisible();
  });

  test('edits a client from detail and updates the status badge', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const name = api.uniqueName('editable-client');
    const email = `${api.uniqueName('editable-client')}@local.dev`;
    const created = await adminApi.post<ClientResponse>('/clients', {
      body: clientPayload(name, email),
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${created.client_id}`);
    await page.getByRole('button', { name: 'Edit Client' }).click();

    const modal = page.locator('.modal-card').filter({ has: page.getByRole('heading', { name: 'Edit Client' }) });
    await modal.getByLabel('Status').selectOption('active');
    await modal.getByLabel('Country / Region *').fill('US');
    await modal.getByLabel('Notes').fill('Updated by Playwright');
    await modal.getByRole('button', { name: 'Save Client' }).click();

    await expect(page.getByRole('status')).toContainText('Client updated');
    await expect(page.getByText('Status: active')).toBeVisible();
    await expect(page.locator('.workspace-metric-chip').filter({ hasText: 'client status' })).toContainText('active');
    await page.getByRole('button', { name: 'Show Details' }).click();
    await expect(page.getByText('Updated by Playwright')).toBeVisible();
  });

  test('starts onboarding from the client list quick action and auto-loads the pipeline in client detail', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const template = await adminApi.post<{ template_id: string; name: string }>('/onboarding-templates', {
      body: {
        name: api.uniqueName('list-launch-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [{ name: 'Schedule kickoff', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const name = api.uniqueName('list-launch-client');
    const email = `${api.uniqueName('list-launch-client')}@local.dev`;
    const created = await adminApi.post<ClientResponse>('/clients', {
      body: clientPayload(name, email),
      expectedStatus: 201,
    });

    await adminSession.goto(page, '/admin/clients');
    await page.getByLabel('Published template').selectOption(template.template_id);
    await page.getByPlaceholder('Search clients by name').fill(name);

    const row = page.locator('.list-row').filter({ hasText: name }).first();
    await row.getByRole('button', { name: 'Start Onboarding' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const instances = await adminApi.get<OnboardingListItem[]>('/onboarding-instances', {
      query: { limit: 200, offset: 0 },
    });
    const createdInstance = instances.find((item) => item.client_id === created.client_id);
    expect(createdInstance).toBeTruthy();

    await row.getByRole('link', { name: 'Details' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/clients/${created.client_id}$`));
    await expect(page.getByRole('heading', { name: 'Onboarding Pipeline' })).toBeVisible();
  });
});

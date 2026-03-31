import { expect, test } from '../fixtures/test';

type ClientResponse = {
  client_id: string;
  name: string;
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
    const name = api.uniqueName('client');
    const email = `${api.uniqueName('pw-client')}@local.dev`;
    const ownerEmail = `${api.uniqueName('pw-client-owner')}@local.dev`;
    const createClientCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Create Client' }) });

    await adminSession.goto(page, '/admin/clients');

    await createClientCard.getByLabel('Name *', { exact: true }).fill(name);
    await createClientCard.getByLabel('Business Email *').fill(email);
    await createClientCard.getByLabel('Primary Contact Name *').fill('Jane Contact');
    await createClientCard.getByLabel('Primary Contact Email *').fill(ownerEmail);
    await createClientCard.getByLabel('Phone Number *').fill('+1 787 555 0123');
    await createClientCard.getByLabel('Country / Region *').fill('PR');
    await createClientCard.getByRole('button', { name: 'Create Client' }).click();

    await expect(page.getByRole('status')).toContainText('Client created');

    await page.getByPlaceholder('Search clients by name').fill(name);
    await expect(page.locator('.list-row').filter({ hasText: name }).first()).toBeVisible();
    await page.getByRole('link', { name: 'Details' }).first().click();

    await expect(page.getByRole('heading', { name })).toBeVisible();
    await expect(page.getByText(email)).toBeVisible();

    const duplicateWarningEmail = `${api.uniqueName('pw-client-warning')}@local.dev`;
    const duplicateWarningOwnerEmail = `${api.uniqueName('pw-client-warning-owner')}@local.dev`;

    await page.goto('/admin/clients');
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
    const adminApi = api.forUser(adminSession.userId);
    const name = api.uniqueName('dashboard-client');
    const email = `${api.uniqueName('dashboard-client')}@local.dev`;
    const created = await adminApi.post<ClientResponse>('/clients', {
      body: clientPayload(name, email),
      expectedStatus: 201,
    });

    await adminSession.goto(page, '/admin');
    await page.getByRole('link', { name: 'View Clients' }).click();
    await page.getByPlaceholder('Search clients by name').fill(name);
    await page.getByRole('link', { name: 'Details' }).first().click();

    await expect(page).toHaveURL(new RegExp(`/admin/clients/${created.client_id}$`));
    await expect(page.getByRole('heading', { name })).toBeVisible();
  });
});

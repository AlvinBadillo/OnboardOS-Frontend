import { expect, test } from '../fixtures/test';

type Client = {
  client_id: string;
  name: string;
};

type OnboardingTemplate = {
  template_id: string;
  name: string;
};

test.describe('blocker workflow', () => {
  test('creates blockers, closes one, views closed blockers, and allows opening new blockers after resolution', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const templateStepName = 'Collect legal docs';
    const firstBlockerTitle = 'Waiting on contract signature';
    const secondBlockerTitle = 'Client IT access pending';

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('blocker-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [{ name: templateStepName, is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('blocker-client'),
        business_email: `${api.uniqueName('blocker-client')}@local.dev`,
        primary_contact_name: 'Blocker Contact',
        primary_contact_email: `${api.uniqueName('blocker-contact')}@local.dev`,
        phone_number: '+1 787 555 0777',
        country_region: 'PR',
        status: 'draft',
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByLabel('Published template').selectOption(template.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const phasePanel = page.locator('.panel.subtle').filter({ hasText: 'Kickoff' }).first();
    const stepRow = phasePanel.locator('.list-row').filter({ hasText: templateStepName }).first();

    await stepRow.getByRole('button', { name: /View Blockers/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Blockers');

    await page.getByPlaceholder('blocker title').fill(firstBlockerTitle);
    await page.getByPlaceholder('description (optional)').fill('Client legal team has not signed yet');
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');
    await expect(page.getByText(firstBlockerTitle).first()).toBeVisible();

    await page.getByPlaceholder('resolution notes').first().fill('Received signed contract and validated documents');
    await page.getByPlaceholder('reason (optional)').first().fill('Issue resolved by client legal team');
    await page.getByRole('button', { name: 'Close Blocker' }).first().click();
    await expect(page.getByRole('status')).toContainText('Blocker closed');

    await page.getByRole('button', { name: /Closed \(\d+\)/ }).click();
    await expect(page.getByText(firstBlockerTitle).first()).toBeVisible();

    await page.getByRole('button', { name: /Active \(\d+\)/ }).click();
    await expect(page.getByText('No blockers in this view.')).toBeVisible();

    await page.getByPlaceholder('blocker title').fill(secondBlockerTitle);
    await page.getByPlaceholder('description (optional)').fill('Waiting for client admin account provisioning');
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');
    await expect(page.getByText(secondBlockerTitle).first()).toBeVisible();

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(stepRow.getByText('active blockers: 1')).toBeVisible();
  });
});

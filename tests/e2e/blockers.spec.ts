import type { Page } from '@playwright/test';

import { expect, test } from '../fixtures/test';

type Client = {
  client_id: string;
  name: string;
};

type OnboardingTemplate = {
  template_id: string;
  name: string;
};

type User = {
  user_id: string;
  email: string;
};

function stepButton(page: Page, name: string) {
  return page.locator('.manager-step-list-item').filter({ hasText: name }).first();
}

function stepWorkspace(page: Page) {
  return page.locator('.manager-step-workspace');
}

test.describe('blocker workflow', () => {
  test('creates blockers, closes one, views closed blockers, and allows opening new blockers after resolution', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const templateStepName = 'Collect legal docs';
    const followUpStepName = 'Configure launch settings';
    const firstBlockerTitle = 'Waiting on contract signature';
    const secondBlockerTitle = 'Client IT access pending';

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('blocker-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [
              { name: templateStepName, is_mandatory: true },
              { name: followUpStepName, is_mandatory: true },
            ],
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

    const workspace = stepWorkspace(page);
    const stepRow = stepButton(page, templateStepName);
    const followUpStepRow = stepButton(page, followUpStepName);

    await expect(workspace).toContainText(templateStepName);
    await workspace.getByRole('button', { name: /View Blockers/ }).click();
    await expect(page.getByRole('dialog')).toContainText('Blockers');

    await page.getByPlaceholder('blocker title').fill(firstBlockerTitle);
    await page.getByPlaceholder('description (optional)').fill('Client legal team has not signed yet');
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');
    await expect(page.getByText(firstBlockerTitle).first()).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await expect(stepRow).toContainText('blocked');
    await expect(followUpStepRow).toContainText('not started');
    await followUpStepRow.click();
    await expect(workspace).toContainText(followUpStepName);
    await workspace.locator('select').first().selectOption('in_progress');
    await workspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Task status updated');
    await expect(followUpStepRow).toContainText('in progress');

    await stepRow.click();
    await expect(workspace).toContainText(templateStepName);
    await workspace.getByRole('button', { name: /View Blockers/ }).click();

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
    await expect(workspace).toContainText('1 active blocker');
  });

  test('allows a client admin to resolve and update blockers from the client workspace', async ({
    page,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const blockerTitle = api.uniqueName('client-admin-blocker');
    const clientAdminEmail = `${api.uniqueName('client-admin-blockers')}@local.dev`;
    const clientAdminPassword = 'PlaywrightUser123!';

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('client-admin-blocker-template'),
        status: 'published',
        phases: [
          {
            name: 'Client Admin Phase',
            tasks: [{ name: 'Client Admin Step', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('client-admin-blocker-client'),
        business_email: `${api.uniqueName('client-admin-blocker-client')}@local.dev`,
        primary_contact_name: 'Client Admin Blocker Contact',
        primary_contact_email: `${api.uniqueName('client-admin-blocker-contact')}@local.dev`,
        phone_number: '+1 787 555 0888',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('client-admin-blocker-user'),
        email: clientAdminEmail,
        password: clientAdminPassword,
        client_id: client.client_id,
        roles: ['client_admin'],
        is_active: true,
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

    await page.goto('/login');
    await page.getByLabel('Email').fill(clientAdminEmail);
    await page.getByLabel('Password').fill(clientAdminPassword);
    await page.getByRole('button', { name: /log in/i }).click();
    await page.goto(`/client/${client.client_id}`);

    const stepWorkspace = page.locator('#client-workspace .manager-step-workspace');
    await expect(stepWorkspace).toContainText('Client Admin Step');
    await stepWorkspace.getByRole('button', { name: /View Blockers/ }).click();

    await page.getByPlaceholder('blocker title').fill(blockerTitle);
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');

    await page.locator('select').filter({ has: page.locator('option[value="resolved"]') }).last().selectOption('resolved');
    await page.getByPlaceholder('resolution notes').first().fill('Resolved by client admin');
    await page.getByRole('button', { name: 'Update Blocker' }).first().click();
    await expect(page.getByRole('status')).toContainText('Blocker status updated');

    await page.getByRole('button', { name: /Closed \(\d+\)/ }).click();
    await expect(page.getByText(blockerTitle).first()).toBeVisible();
  });
});

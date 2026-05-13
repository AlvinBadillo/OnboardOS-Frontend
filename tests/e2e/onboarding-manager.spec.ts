import { expect, test } from '../fixtures/test';

type OnboardingTemplate = {
  template_id: string;
};

type TemplateListItem = {
  template_id: string;
  name: string;
};

type Client = {
  client_id: string;
  name?: string;
};

type OnboardingInstance = {
  instance_id: string;
  phases: Array<{
    steps: Array<{
      step_instance_id: string;
      name: string;
    }>;
  }>;
};

test.describe('Medido Onboarding Manager workspace controls', () => {
  test('preserves template descriptions as instance instructions while notes persist separately', async ({
    browser,
    page,
    api,
    adminSession,
    medidoOnboardingManagerSession,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const templateName = api.uniqueName('described-template');
    const stepName = api.uniqueName('described-step');
    const stepDescription = `Complete ${stepName} using the original worksheet instructions.`;
    const runtimeNotes = `Runtime notes for ${stepName} after client follow-up.`;
    const clientName = api.uniqueName('described-client');

    await adminSession.goto(page, '/admin/templates/new');
    const createTemplateCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('button', { name: 'Create Template' }) });
    await createTemplateCard.getByLabel('Name *', { exact: true }).fill(templateName);
    await createTemplateCard.getByLabel('Status').selectOption('published');
    await createTemplateCard.getByLabel('Phase Name *').fill('Instructions Phase');
    await createTemplateCard.getByLabel('Task Name').fill(stepName);
    await createTemplateCard.getByLabel('Task Description').fill(stepDescription);
    await createTemplateCard.getByRole('button', { name: 'Create Template' }).click();
    await expect(page.getByRole('status')).toContainText('Template created');

    await page.goto('/admin/steps');
    await page.getByPlaceholder('Search step/template/phase').fill(stepName);
    const catalogRow = page.locator('.list-row').filter({ hasText: stepName }).first();
    await expect(catalogRow).toContainText(stepDescription);

    const templates = await adminApi.get<TemplateListItem[]>('/onboarding-templates', {
      query: { search: templateName, limit: 25, offset: 0 },
    });
    const template = templates.find((item) => item.name === templateName);
    expect(template).toBeTruthy();

    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: clientName,
        business_email: `${api.uniqueName('described-client')}@local.dev`,
        primary_contact_name: 'Description Contact',
        primary_contact_email: `${api.uniqueName('described-contact')}@local.dev`,
        phone_number: '+1 787 555 0444',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });

    await page.goto('/admin/clients');
    await page.getByLabel('Published template').selectOption(template!.template_id);
    await page.getByPlaceholder('Search clients by name').fill(clientName);
    const clientRow = page.locator('.list-row').filter({ hasText: clientName }).first();
    await clientRow.getByRole('button', { name: 'Start Onboarding' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const managerPage = await browser.newPage();
    try {
      await medidoOnboardingManagerSession.goto(managerPage, `/onboarding-manager/clients/${client.client_id}`);
      const stepRow = managerPage.locator('.list-row').filter({ hasText: stepName }).first();
      await expect(stepRow).toContainText(stepDescription);

      await stepRow.getByLabel('Task Notes').fill(runtimeNotes);
      await stepRow.getByRole('button', { name: 'Save Notes' }).click();
      await expect(managerPage.getByRole('status')).toContainText('Task notes saved');
      await expect(stepRow).toContainText(stepDescription);
      await expect(stepRow).toContainText(runtimeNotes);

      await managerPage.reload();
      const reloadedStepRow = managerPage.locator('.list-row').filter({ hasText: stepName }).first();
      await expect(reloadedStepRow).toContainText(stepDescription);
      await expect(reloadedStepRow).toContainText(runtimeNotes);
      await expect(reloadedStepRow).not.toContainText(`Description: ${runtimeNotes}`);

      await reloadedStepRow.locator('select').first().selectOption('in_progress');
      await reloadedStepRow.getByRole('button', { name: 'Update Status' }).click();
      await expect(managerPage.getByRole('status')).toContainText('Task status updated');
      await expect(reloadedStepRow).toContainText(stepDescription);
      await expect(reloadedStepRow).toContainText(runtimeNotes);
    } finally {
      await managerPage.close();
    }
  });

  test('reveals the latest pipeline from the manager queue', async ({
    page,
    api,
    medidoOnboardingManagerSession,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const clientName = api.uniqueName('mgr-queue-client');

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('mgr-queue-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [{ name: 'Queue Pipeline Step', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });

    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: clientName,
        business_email: `${api.uniqueName('mgr-queue-client')}@local.dev`,
        primary_contact_name: 'Queue Contact',
        primary_contact_email: `${api.uniqueName('mgr-queue-contact')}@local.dev`,
        phone_number: '+1 787 555 0777',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });

    await adminApi.post<OnboardingInstance>('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
      },
      expectedStatus: 201,
    });

    await medidoOnboardingManagerSession.goto(page, '/onboarding-manager');
    await page.getByPlaceholder('Search client name, ID, or onboarding status').fill(clientName);
    await page.getByRole('button', { name: 'View Latest Pipeline' }).click();

    const pipelineSection = page.locator('article.card').filter({
      has: page.getByRole('heading', { name: 'Task Ownership Control' }),
    });
    await expect(pipelineSection).toContainText(client.client_id);
    await expect(pipelineSection).toContainText('Queue Pipeline Step');
    await expect.poll(async () =>
      pipelineSection.evaluate((node) => {
        const box = node.getBoundingClientRect();
        return box.top >= 0 && box.top < window.innerHeight * 0.35;
      }),
    ).toBe(true);
  });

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

  test('approves and rejects submitted approval steps from the manager inbox', async ({
    page,
    api,
    medidoOnboardingManagerSession,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const managerApi = await api.forRole('medido_onboarding_manager');
    const rejectStepName = api.uniqueName('mgr-reject-approval-step');
    const approveStepName = api.uniqueName('mgr-approve-approval-step');
    const clientName = api.uniqueName('mgr-approval-client');

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('mgr-approval-template'),
        status: 'published',
        phases: [
          {
            name: 'Approval Inbox Phase',
            tasks: [
              { name: rejectStepName, is_mandatory: true, requires_approval: true },
              { name: approveStepName, is_mandatory: true, requires_approval: true },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: clientName,
        business_email: `${api.uniqueName('mgr-approval-client')}@local.dev`,
        primary_contact_name: 'Approval Contact',
        primary_contact_email: `${api.uniqueName('mgr-approval-contact')}@local.dev`,
        phone_number: '+1 787 555 0666',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });

    await adminApi.patch<Client>(`/clients/${client.client_id}`, {
      body: {
        onboarding_manager_user_id: managerApi.userId,
      },
    });

    const instance = await adminApi.post<OnboardingInstance>('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
      },
      expectedStatus: 201,
    });

    const steps = instance.phases.flatMap((phase) => phase.steps);
    const rejectStep = steps.find((step) => step.name === rejectStepName);
    const approveStep = steps.find((step) => step.name === approveStepName);
    expect(rejectStep).toBeTruthy();
    expect(approveStep).toBeTruthy();

    await managerApi.post(`/step-instances/${rejectStep!.step_instance_id}/submit`);
    await managerApi.post(`/step-instances/${approveStep!.step_instance_id}/submit`);

    await medidoOnboardingManagerSession.goto(page, '/onboarding-manager');

    const approvalsInbox = page.locator('article.card').filter({
      has: page.getByRole('heading', { name: 'Pending Approvals Inbox' }),
    });
    const rejectRow = approvalsInbox.locator('.list-row').filter({ hasText: rejectStepName }).first();
    await expect(rejectRow).toBeVisible();
    await rejectRow.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByRole('status')).toContainText('Reason required');

    await rejectRow.getByPlaceholder('notes (optional)').fill('Needs clearer evidence');
    await rejectRow.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByRole('status')).toContainText('Step rejected');
    await expect(approvalsInbox.locator('.list-row').filter({ hasText: rejectStepName })).toHaveCount(0);

    const approveRow = approvalsInbox.locator('.list-row').filter({ hasText: approveStepName }).first();
    await expect(approveRow).toBeVisible();
    await approveRow.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('status')).toContainText('Step approved');
    await expect(approvalsInbox.locator('.list-row').filter({ hasText: approveStepName })).toHaveCount(0);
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

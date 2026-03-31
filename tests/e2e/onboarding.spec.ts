import { expect, test } from '../fixtures/test';

type Client = {
  client_id: string;
  name: string;
};

type OnboardingTemplate = {
  template_id: string;
  name: string;
  phases: Array<{
    phase_template_id: string;
    tasks: Array<{
      step_template_id: string;
    }>;
  }>;
};

type OnboardingInstance = {
  instance_id: string;
};

type OnboardingListItem = {
  instance_id: string;
  client_id: string;
};

test.describe('client onboarding workspace', () => {
  test('starts onboarding, loads pipeline by id, creates client phases/steps, assigns owner, and updates/deletes the client phase', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = api.forUser(adminSession.userId);
    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('published-template'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff',
            tasks: [
              {
                name: 'Template Step',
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
        name: api.uniqueName('onboarding-client'),
        business_email: `${api.uniqueName('onboarding-client')}@local.dev`,
        primary_contact_name: 'Pipeline Owner',
        primary_contact_email: `${api.uniqueName('pipeline-owner')}@local.dev`,
        phone_number: '+1 787 555 0444',
        country_region: 'PR',
        status: 'draft',
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');
    await expect(page.getByRole('heading', { name: 'Onboarding Pipeline' })).toBeVisible();

    const instances = await adminApi.get<OnboardingListItem[]>('/onboarding-instances', {
      query: { limit: 200, offset: 0 },
    });
    const createdInstance = instances.find((item) => item.client_id === client.client_id);
    expect(createdInstance).toBeTruthy();

    await page.getByLabel('Existing onboarding instance').fill(createdInstance!.instance_id);
    await page.getByRole('button', { name: 'Load Pipeline' }).click();
    await expect(page.getByRole('heading', { name: 'Onboarding Pipeline' })).toBeVisible();

    await page.getByLabel('Phase name *').fill('Client Specific Phase');
    await page.getByLabel('Initial step name *').fill('Client Initial Step');
    await page.getByRole('button', { name: 'Create Client Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Client phase created');

    const clientSpecificPanel = page.locator('.panel.subtle').filter({
      has: page.getByText('Client Specific Phase'),
    }).first();
    await clientSpecificPanel.getByLabel('Step name *').fill('Follow-up Step');
    await clientSpecificPanel.getByRole('button', { name: 'Add Client Step' }).click();
    await expect(page.getByRole('status')).toContainText('Client step created');

    await clientSpecificPanel.getByPlaceholder('owner_user_id').first().fill(adminSession.userId);
    await clientSpecificPanel.getByPlaceholder('reason (optional)').first().fill('Playwright assignment');
    await clientSpecificPanel.getByRole('button', { name: 'Assign Owner' }).first().click();
    await expect(page.getByRole('status')).toContainText('Task owner assigned');

    const promptResponses = [
      'Client Specific Phase Updated',
      'Updated description',
      '7',
      'Updated notes',
    ];
    const promptHandler = async (dialog: { accept: (promptText?: string) => Promise<void> }) => {
      const next = promptResponses.shift() ?? '';
      await dialog.accept(next);
      if (promptResponses.length === 0) {
        page.off('dialog', promptHandler);
      }
    };
    page.on('dialog', promptHandler);
    await clientSpecificPanel.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('status')).toContainText('Client phase updated');

    page.once('dialog', (dialog) => dialog.accept('Cleanup'));
    await clientSpecificPanel.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('Client phase deleted');

    await expect(page.getByText('Client Specific Phase Updated')).toHaveCount(0);
  });

  test('shows active onboarding conflict and allows admin override retry', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = api.forUser(adminSession.userId);
    const firstTemplate = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('conflict-template-a'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff A',
            tasks: [{ name: 'Task A', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const secondTemplate = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('conflict-template-b'),
        status: 'published',
        phases: [
          {
            name: 'Kickoff B',
            tasks: [{ name: 'Task B', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('conflict-client'),
        business_email: `${api.uniqueName('conflict-client')}@local.dev`,
        primary_contact_name: 'Conflict Contact',
        primary_contact_email: `${api.uniqueName('conflict-contact')}@local.dev`,
        phone_number: '+1 787 555 0555',
        country_region: 'PR',
        status: 'draft',
      },
      expectedStatus: 201,
    });

    await adminApi.post<OnboardingInstance>('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: firstTemplate.template_id,
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByLabel('Published template').selectOption(secondTemplate.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();

    await expect(page.getByRole('status')).toContainText('Conflict');

    await page.getByLabel('Use admin override (only if backend allows)').check();
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();

    await expect(page.getByRole('status')).toContainText('Onboarding started');
  });
});

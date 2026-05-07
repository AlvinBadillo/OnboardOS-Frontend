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

type User = {
  user_id: string;
  name: string;
};

test.describe('client onboarding workspace', () => {
  test('starts onboarding, loads pipeline by id, creates client phases/steps, assigns owner, and updates/deletes the client phase', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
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
                requires_attachment: true,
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
    const clientOwner = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('onboarding-owner'),
        email: `${api.uniqueName('onboarding-owner')}@local.dev`,
        password: 'PlaywrightUser123!',
        client_id: client.client_id,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const instances = await adminApi.get<OnboardingListItem[]>('/onboarding-instances', {
      query: { limit: 200, offset: 0 },
    });
    const createdInstance = instances.find((item) => item.client_id === client.client_id);
    expect(createdInstance).toBeTruthy();

    await expect(page.getByRole('heading', { name: 'Onboarding Pipeline' })).toBeVisible();

    const templateStepRow = page.locator('.list-row').filter({ hasText: 'Template Step' }).first();
    await templateStepRow.locator('input[type="file"]').setInputFiles({
      name: 'owner-evidence.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('owner evidence'),
    });
    await expect(page.getByRole('status')).toContainText('Attachment uploaded');
    await expect(templateStepRow).toContainText('owner-evidence.txt');
    page.once('dialog', (dialog) => dialog.accept());
    await templateStepRow.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('status')).toContainText('Attachment removed');
    await expect(templateStepRow).not.toContainText('owner-evidence.txt');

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

    await clientSpecificPanel
      .locator('select')
      .filter({ has: page.locator(`option[value="${clientOwner.user_id}"]`) })
      .first()
      .selectOption(clientOwner.user_id);
    await clientSpecificPanel.getByPlaceholder('reason (optional)').first().fill('Playwright assignment');
    await clientSpecificPanel.getByRole('button', { name: 'Assign Owner' }).first().click();
    await expect(page.getByRole('status')).toContainText('Task owner assigned');
    const assignedOwnerRow = clientSpecificPanel.locator('.list-row').filter({ hasText: 'owner:' }).first();
    await expect(assignedOwnerRow).toContainText(`owner: ${clientOwner.name}`);
    await expect(assignedOwnerRow).not.toContainText(clientOwner.user_id);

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

  test('allows an active client without a current instance to start onboarding, delete it, and assign a replacement template', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const firstTemplate = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('replacement-template-a'),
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
        name: api.uniqueName('replacement-template-b'),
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
        status: 'active',
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByLabel('Published template').selectOption(firstTemplate.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const firstInstances = await adminApi.get<OnboardingListItem[]>('/onboarding-instances', {
      query: { limit: 200, offset: 0 },
    });
    const createdInstance = firstInstances.find((item) => item.client_id === client.client_id);
    expect(createdInstance).toBeTruthy();

    const promptText = `DELETE ${createdInstance!.instance_id}`;
    const dialogHandler = async (dialog: { message: () => string; accept: (promptText?: string) => Promise<void> }) => {
      if (dialog.message().includes('Type DELETE')) {
        await dialog.accept(promptText);
        page.off('dialog', dialogHandler);
        return;
      }
      await dialog.accept();
    };
    page.on('dialog', dialogHandler);
    await page.getByRole('button', { name: 'Remove Current Instance' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding instance removed');

    await page.getByLabel('Published template').selectOption(secondTemplate.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');
    await expect(page.getByRole('button', { name: 'Preview phase Kickoff B' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Onboarding From Template' })).toBeDisabled();
    await expect(page.getByLabel('Existing onboarding instance')).toContainText('Instance');
  });

  test('updates task statuses, reopens phases on revert, and supports override phase completion', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('status-template'),
        status: 'published',
        phases: [
          {
            name: 'Phase One',
            tasks: [{ name: 'Phase One Task', is_mandatory: true }],
          },
          {
            name: 'Phase Two',
            tasks: [{ name: 'Phase Two Task', is_mandatory: true }],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('status-client'),
        business_email: `${api.uniqueName('status-client')}@local.dev`,
        primary_contact_name: 'Status Contact',
        primary_contact_email: `${api.uniqueName('status-contact')}@local.dev`,
        phone_number: '+1 787 555 0666',
        country_region: 'PR',
        status: 'draft',
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/clients/${client.client_id}`);
    await page.getByLabel('Published template').selectOption(template.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const instances = await adminApi.get<OnboardingListItem[]>('/onboarding-instances', {
      query: { limit: 200, offset: 0 },
    });
    const createdInstance = instances.find((item) => item.client_id === client.client_id);
    expect(createdInstance).toBeTruthy();

    await expect(page.getByRole('heading', { name: 'Onboarding Pipeline' })).toBeVisible();

    const phaseOnePanel = page.locator('.panel.subtle').filter({
      has: page.getByText('Phase One'),
    }).first();
    const phaseTwoPanel = page.locator('.panel.subtle').filter({
      has: page.getByText('Phase Two'),
    }).first();
    const phaseOneTaskRow = phaseOnePanel.locator('.list-row').filter({
      has: page.getByText('Phase One Task'),
    }).first();

    await phaseOneTaskRow.locator('select').first().selectOption('completed');
    await phaseOneTaskRow.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Task status updated');
    await expect(page.getByRole('status')).toContainText('phase auto-completed');
    await expect(page.getByRole('status')).toContainText('next phase activated');
    await expect(phaseOnePanel).toContainText('status: completed');
    await expect(phaseTwoPanel).toContainText('status: in_progress');

    await phaseOneTaskRow.locator('select').first().selectOption('in_progress');
    await phaseOneTaskRow.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('phase reopened');
    await expect(phaseOnePanel).toContainText('status: in_progress');

    await phaseOneTaskRow.locator('select').first().selectOption('completed');
    await phaseOneTaskRow.getByRole('button', { name: 'Update Status' }).click();
    await expect(phaseOnePanel).toContainText('status: completed');

    page.once('dialog', (dialog) => dialog.accept('Playwright override completion'));
    await phaseTwoPanel.getByRole('button', { name: 'Override Complete' }).click();
    await expect(page.getByRole('status')).toContainText('Phase completed');
    await expect(page.getByRole('status')).toContainText('onboarding completed');
    await expect(page.getByRole('status')).toContainText('1 task(s) were incomplete');
    await expect(phaseTwoPanel).toContainText('status: completed');
  });
});

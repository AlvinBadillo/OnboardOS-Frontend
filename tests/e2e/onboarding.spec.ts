import type { Page } from '@playwright/test';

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
  phases: Array<{
    steps: StepInstance[];
  }>;
};

type OnboardingListItem = {
  instance_id: string;
  client_id: string;
};

type User = {
  user_id: string;
  name: string;
  email?: string;
};

type StepInstance = {
  step_instance_id: string;
  name: string;
  status: string;
  owner_user_id?: string | null;
};

function phaseButton(page: Page, name: string) {
  return page.locator('.manager-phase-card').filter({ hasText: name }).first();
}

function stepButton(page: Page, name: string) {
  return page.locator('.manager-step-list-item').filter({ hasText: name }).first();
}

function stepWorkspace(page: Page) {
  return page.locator('.manager-step-workspace');
}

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
    const onboardingManagerOwner = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('onboarding-manager-owner'),
        email: `${api.uniqueName('onboarding-manager-owner')}@local.dev`,
        password: 'PlaywrightUser123!',
        roles: ['medido_onboarding_manager'],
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

    const workspace = stepWorkspace(page);
    await expect(workspace).toContainText('Template Step');
    await workspace.locator('input[type="file"]').setInputFiles({
      name: 'owner-evidence.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('owner evidence'),
    });
    await expect(page.getByRole('status')).toContainText('Attachment uploaded');
    await expect(workspace).toContainText('owner-evidence.txt');
    page.once('dialog', (dialog) => dialog.accept());
    await workspace.getByRole('button', { name: 'Remove' }).click();
    await expect(page.getByRole('status')).toContainText('Attachment removed');
    await expect(workspace).not.toContainText('owner-evidence.txt');

    await page.getByRole('button', { name: 'Add Phase' }).click();
    await page.getByLabel('Phase name *').fill('Client Specific Phase');
    await page.getByLabel('Initial step name *').fill('Client Initial Step');
    await page.getByRole('button', { name: 'Create Client Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Client phase created');

    await phaseButton(page, 'Client Specific Phase').click();
    await expect(workspace).toContainText('Client Initial Step');
    const selectedPhasePanel = page.locator('.manager-phase-main').first();
    await selectedPhasePanel.getByLabel('Step name *').fill('Follow-up Step');
    await selectedPhasePanel.getByRole('button', { name: 'Add Client Step' }).click();
    await expect(page.getByRole('status')).toContainText('Client step created');
    await expect(stepButton(page, 'Follow-up Step')).toBeVisible();

    await workspace.getByRole('button', { name: 'Change Owner' }).click();
    await workspace.getByPlaceholder('Search people by name or email').fill(clientOwner.email || clientOwner.name);
    await workspace.locator('.manager-owner-option').filter({ hasText: clientOwner.name }).click();
    await workspace.getByPlaceholder('Reason for the assignment change').fill('Playwright assignment');
    await workspace.getByRole('button', { name: 'Assign Owner' }).click();
    await expect(page.getByRole('status')).toContainText('Task owner assigned');
    await expect(workspace).toContainText(clientOwner.name);
    await expect(workspace).not.toContainText(clientOwner.user_id);

    const reopenOwnerButton = workspace.getByRole('button', { name: 'Change Owner' });
    if (await reopenOwnerButton.isVisible()) {
      await reopenOwnerButton.click();
    }
    await workspace.getByPlaceholder('Search people by name or email').fill(onboardingManagerOwner.email || onboardingManagerOwner.name);
    await workspace.locator('.manager-owner-option').filter({ hasText: onboardingManagerOwner.name }).click();
    await workspace.getByPlaceholder('Reason for the assignment change').fill('Admin assignment to onboarding manager');
    await workspace.getByRole('button', { name: 'Assign Owner' }).click();
    await expect(page.getByRole('status')).toContainText('Task owner assigned');
    await expect(workspace).toContainText(onboardingManagerOwner.name);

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
    await selectedPhasePanel.getByRole('button', { name: 'Edit' }).click();
    await expect(page.getByRole('status')).toContainText('Client phase updated');

    page.once('dialog', (dialog) => dialog.accept('Cleanup'));
    await selectedPhasePanel.getByRole('button', { name: 'Delete' }).click();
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

    const dialogHandler = async (dialog: { message: () => string; accept: (promptText?: string) => Promise<void> }) => {
      if (dialog.message().includes('Type DELETE')) {
        await dialog.accept('DELETE');
        page.off('dialog', dialogHandler);
        return;
      }
      await dialog.accept();
    };
    page.on('dialog', dialogHandler);
    await page.getByRole('button', { name: 'Remove Current Onboarding' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding instance removed');

    await page.getByLabel('Published template').selectOption(secondTemplate.template_id);
    await page.getByRole('button', { name: 'Start Onboarding From Template' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');
    await expect(phaseButton(page, 'Kickoff B')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Start Onboarding From Template' })).toBeDisabled();
    await expect(page.getByLabel('Existing onboarding')).toContainText('Onboarding Run');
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

    const workspace = stepWorkspace(page);
    const phaseOnePanel = phaseButton(page, 'Phase One');
    const phaseTwoPanel = phaseButton(page, 'Phase Two');
    await phaseOnePanel.click();
    await stepButton(page, 'Phase One Task').click();
    await expect(workspace).toContainText('Phase One Task');

    await workspace.locator('select').first().selectOption('completed');
    await workspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Task status updated');
    await expect(page.getByRole('status')).toContainText('phase auto-completed');
    await expect(page.getByRole('status')).toContainText('next phase activated');
    await expect(phaseOnePanel).toContainText('completed');
    await expect(phaseTwoPanel).toContainText('in progress');

    await workspace.locator('select').first().selectOption('in_progress');
    await workspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('phase reopened');
    await expect(phaseOnePanel).toContainText('in progress');

    await workspace.locator('select').first().selectOption('completed');
    await workspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(phaseOnePanel).toContainText('completed');

    page.once('dialog', (dialog) => dialog.accept('Playwright override completion'));
    await phaseTwoPanel.click();
    await page.locator('.manager-phase-main').getByRole('button', { name: 'Override Complete' }).click();
    await expect(page.getByRole('status')).toContainText('Phase completed');
    await expect(page.getByRole('status')).toContainText('onboarding completed');
    await expect(page.getByRole('status')).toContainText('1 task(s) were incomplete');
    await expect(phaseTwoPanel).toContainText('completed');
  });

  test('client members update assigned task status and client admins can submit approval tasks', async ({
    page,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const managerApi = await api.forRole('medido_onboarding_manager');
    const clientMemberPassword = 'PlaywrightUser123!';
    const clientAdminPassword = 'PlaywrightUser123!';
    const clientMemberEmail = `${api.uniqueName('client-member-status')}@local.dev`;
    const clientAdminEmail = `${api.uniqueName('client-admin-status')}@local.dev`;
    async function loginAs(email: string, password: string) {
      await page.context().clearCookies();
      await page.goto('/login');
      await page.evaluate(() => window.localStorage.clear());
      await page.getByLabel('Email').fill(email);
      await page.getByLabel('Password').fill(password);
      const loginResponse = page.waitForResponse(
        (response) => response.url().includes('/auth/login') && response.request().method() === 'POST',
      );
      await page.getByRole('button', { name: /log in/i }).click();
      expect((await loginResponse).ok()).toBeTruthy();
    }

    const template = await adminApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('client-status-template'),
        status: 'published',
        phases: [
          {
            name: 'Approval Phase',
            tasks: [
              { name: 'Client Member Approval Task', is_mandatory: true, requires_approval: true },
              { name: 'Client Admin Approval Task', is_mandatory: true, requires_approval: true },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });
    const client = await adminApi.post<Client>('/clients', {
      body: {
        name: api.uniqueName('client-status-client'),
        business_email: `${api.uniqueName('client-status-client')}@local.dev`,
        primary_contact_name: 'Status Contact',
        primary_contact_email: `${api.uniqueName('client-status-contact')}@local.dev`,
        phone_number: '+1 787 555 0999',
        country_region: 'PR',
        status: 'active',
      },
      expectedStatus: 201,
    });
    const clientMember = await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('assigned-client-member'),
        email: clientMemberEmail,
        password: clientMemberPassword,
        client_id: client.client_id,
        roles: ['client_member'],
        is_active: true,
      },
      expectedStatus: 201,
    });
    await adminApi.post<User>('/users', {
      body: {
        name: api.uniqueName('status-client-admin'),
        email: clientAdminEmail,
        password: clientAdminPassword,
        client_id: client.client_id,
        roles: ['client_admin'],
        is_active: true,
      },
      expectedStatus: 201,
    });

    const instance = await managerApi.post<OnboardingInstance>('/onboarding-instances', {
      body: {
        client_id: client.client_id,
        template_id: template.template_id,
        status: 'active',
        responsibility: 'client',
      },
      expectedStatus: 201,
    });
    const memberStep = instance.phases[0].steps.find((step) => step.name === 'Client Member Approval Task');
    expect(memberStep).toBeTruthy();
    await adminApi.patch<StepInstance>(`/step-instances/${memberStep!.step_instance_id}/owner`, {
      body: {
        owner_user_id: clientMember.user_id,
        reason: 'Playwright assigned client member status update',
      },
    });

    await loginAs(clientMemberEmail, clientMemberPassword);
    await page.goto(`/client/${client.client_id}`);

    const clientWorkspace = page.locator('#client-workspace');
    const selectedStepWorkspace = clientWorkspace.locator('.manager-step-workspace');
    await clientWorkspace.getByRole('button', { name: /Client Member Approval Task/ }).first().click();
    await selectedStepWorkspace.locator('select.client-step-status-select').selectOption('in_progress');
    await selectedStepWorkspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Step status updated');
    await expect(selectedStepWorkspace).toContainText('in progress');
    await selectedStepWorkspace.locator('select.client-step-status-select').selectOption('submitted');
    await selectedStepWorkspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Step status updated');
    await expect(selectedStepWorkspace).toContainText('submitted');

    await clientWorkspace.getByRole('button', { name: /Client Admin Approval Task/ }).first().click();
    await expect(selectedStepWorkspace.getByRole('button', { name: 'Update Status' })).toBeDisabled();

    await loginAs(clientAdminEmail, clientAdminPassword);
    await page.goto(`/client/${client.client_id}`);

    const adminClientWorkspace = page.locator('#client-workspace');
    const adminSelectedStepWorkspace = adminClientWorkspace.locator('.manager-step-workspace');
    await adminClientWorkspace.getByRole('button', { name: /Client Admin Approval Task/ }).first().click();
    await adminSelectedStepWorkspace.locator('select.client-step-status-select').selectOption('submitted');
    await adminSelectedStepWorkspace.getByRole('button', { name: 'Update Status' }).click();
    await expect(page.getByRole('status')).toContainText('Step status updated');
    await expect(adminSelectedStepWorkspace).toContainText('submitted');
  });
});

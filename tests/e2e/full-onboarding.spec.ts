import { expect, test } from '../fixtures/test';

type Client = {
  client_id: string;
  name: string;
};

type User = {
  user_id: string;
  name: string;
  email: string;
  roles: string[];
};

type OnboardingTemplate = {
  template_id: string;
  name: string;
  status?: string;
};

type StepInstance = {
  step_instance_id: string;
  name: string;
  status: string;
  owner_user_id?: string | null;
};

type PhaseInstance = {
  name: string;
  status: string;
  steps: StepInstance[];
};

type OnboardingInstance = {
  instance_id: string;
  client_id: string;
  status: string;
  phases: PhaseInstance[];
};

type OnboardingInstanceDetail = {
  onboarding_instance: OnboardingInstance;
  progress?: {
    task_completion_percent: number;
    completed_tasks: number;
    total_tasks: number;
  };
};

const PASSWORD = 'PlaywrightUser123!';

async function loginAs(page: import('@playwright/test').Page, email: string, password = PASSWORD) {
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

async function createUserFromAdminDialog(
  page: import('@playwright/test').Page,
  input: {
    name: string;
    email: string;
    userType: string;
    clientName?: string;
  },
) {
  await page.getByRole('button', { name: 'New User' }).click();
  const dialog = page.getByRole('dialog').filter({
    has: page.getByRole('heading', { name: 'Create User' }),
  });

  await dialog.getByLabel('Name *', { exact: true }).fill(input.name);
  await dialog.getByLabel('Email *').fill(input.email);
  await dialog.getByLabel('Password').fill(PASSWORD);
  await dialog.getByLabel('User Type').selectOption(input.userType);

  if (input.clientName) {
    const clientSelect = dialog.getByLabel('Client *');
    await expect.poll(async () => clientSelect.locator('option').count()).toBeGreaterThan(1);
    await clientSelect.selectOption({ label: input.clientName });
  }

  await dialog.getByRole('button', { name: 'Create User' }).click();
  await expect(page.getByRole('status')).toContainText('User created');
  await expect(dialog).toBeHidden();
}

async function createClientFromAdminUI(
  page: import('@playwright/test').Page,
  input: { name: string; email: string },
) {
  await page.getByRole('button', { name: 'New Client' }).click();
  const createClientCard = page
    .locator('article.card')
    .filter({ has: page.getByRole('heading', { name: 'Create Client' }) });

  await createClientCard.getByLabel('Name *', { exact: true }).fill(input.name);
  await createClientCard.getByLabel('Business Email *').fill(input.email);
  await createClientCard.getByLabel('Primary Contact Name *').fill('Ultimate Contact');
  await createClientCard.getByLabel('Primary Contact Email *').fill(input.email.replace('@', '.contact@'));
  await createClientCard.getByLabel('Phone Number *').fill('+1 787 555 0199');
  await createClientCard.getByLabel('Country / Region *').fill('PR');
  await createClientCard.getByLabel('Notes').fill('Created by ultimate onboarding e2e');
  await createClientCard.getByRole('button', { name: 'Create Client' }).click();

  await expect(page.getByRole('status')).toContainText('Client created');
}

async function fillTask(
  phasePanel: import('@playwright/test').Locator,
  index: number,
  input: {
    name: string;
    description: string;
    requiresApproval?: boolean;
    requiresAttachment?: boolean;
  },
) {
  const taskPanel = phasePanel.locator('.panel.subtle').nth(index);
  await taskPanel.getByLabel('Task Name').fill(input.name);
  await taskPanel.getByLabel('Task Description').fill(input.description);
  if (input.requiresApproval) {
    await taskPanel.getByLabel('Requires Approval').check();
  }
  if (input.requiresAttachment) {
    await taskPanel.getByLabel('Requires Attachment').check();
  }
}

async function createTemplateAsManagerUI(
  page: import('@playwright/test').Page,
  templateName: string,
) {
  await page.goto('/onboarding-manager/templates/new');
  const createTemplateCard = page
    .locator('article.card')
    .filter({ has: page.getByRole('button', { name: 'Create Template' }) });

  await createTemplateCard.getByLabel('Name *', { exact: true }).fill(templateName);
  await createTemplateCard.getByLabel('Status').selectOption('draft');

  const phasePanels = createTemplateCard.locator('> form > .panel');
  const discoveryPhase = phasePanels.nth(0);
  await discoveryPhase.getByLabel('Phase Name *', { exact: true }).fill('Discovery');
  await discoveryPhase.getByLabel('Phase Description').fill('Client kickoff and initial information gathering.');
  await fillTask(discoveryPhase, 0, {
    name: 'Upload requirements packet',
    description: 'Upload the completed onboarding requirements packet.',
    requiresAttachment: true,
  });
  await discoveryPhase.getByRole('button', { name: 'Add Task' }).click();
  await fillTask(discoveryPhase, 1, {
    name: 'Validate primary contacts',
    description: 'Confirm the primary operations and escalation contacts.',
  });

  await createTemplateCard.getByRole('button', { name: 'Add Phase' }).click();
  const securityPhase = phasePanels.nth(1);
  await securityPhase.getByLabel('Phase Name *', { exact: true }).fill('Security Review');
  await securityPhase.getByLabel('Phase Description').fill('Security and access review before go-live.');
  await fillTask(securityPhase, 0, {
    name: 'Submit security questionnaire',
    description: 'Submit the security questionnaire for Medido review.',
    requiresApproval: true,
  });
  await securityPhase.getByRole('button', { name: 'Add Task' }).click();
  await fillTask(securityPhase, 1, {
    name: 'Confirm access roles',
    description: 'Confirm every launch access role is assigned.',
  });

  await createTemplateCard.getByRole('button', { name: 'Create Template' }).click();
  await expect(page.getByRole('status')).toContainText('Template created');

  await page.goto('/onboarding-manager/templates');
  await page.getByPlaceholder('Search templates by name').fill(templateName);
  const row = page.locator('.list-row').filter({ hasText: templateName }).first();
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Publish' }).click();
  await expect(page.getByRole('status')).toContainText('Template published');
  await expect(row).toContainText('status: published');
}

async function selectStep(
  page: import('@playwright/test').Page,
  stepName: string,
  phaseName?: string,
) {
  const workspace = page.locator('#client-workspace');
  if (phaseName) {
    await workspace.getByRole('button', { name: new RegExp(phaseName) }).first().click();
  }
  await workspace.getByRole('button', { name: new RegExp(stepName) }).first().click();
  const stepWorkspace = workspace.locator('.manager-step-workspace');
  await expect(stepWorkspace.getByRole('heading', { name: new RegExp(stepName) })).toBeVisible();
  return stepWorkspace;
}

async function assignSelectedStepToMember(
  stepWorkspace: import('@playwright/test').Locator,
  member: User,
) {
  await stepWorkspace.getByRole('button', { name: 'Change Owner' }).click();
  await stepWorkspace.getByPlaceholder('Search Client Members by name or email').fill(member.email);
  await stepWorkspace.getByRole('button', { name: new RegExp(member.email) }).click();
  await stepWorkspace.getByPlaceholder('Reason for the assignment change').fill('Ultimate onboarding test assignment');
  await stepWorkspace.getByRole('button', { name: 'Assign Owner' }).click();
}

async function updateSelectedStepStatus(
  page: import('@playwright/test').Page,
  stepWorkspace: import('@playwright/test').Locator,
  status: string,
) {
  await stepWorkspace.locator('select.client-step-status-select').selectOption(status);
  await stepWorkspace.getByRole('button', { name: 'Update Status' }).click();
  await expect(page.getByRole('status')).toContainText('Step status updated');
}

test.describe('ultimate onboarding journey', () => {
  test.setTimeout(240_000);

  test('runs a complete onboarding across admin, onboarding manager, client admin, and client members', async ({
    page,
    adminSession,
    api,
  }) => {
    const adminApi = await api.forRole('medido_admin');
    const clientName = api.uniqueName('ultimate-client');
    const templateName = api.uniqueName('ultimate-template');
    const managerEmail = `${api.uniqueName('ultimate-manager')}@local.dev`;
    const clientAdminEmail = `${api.uniqueName('ultimate-client-admin')}@local.dev`;
    const memberOneEmail = `${api.uniqueName('ultimate-member-one')}@local.dev`;
    const memberTwoEmail = `${api.uniqueName('ultimate-member-two')}@local.dev`;

    await adminSession.goto(page, '/admin/clients');
    await createClientFromAdminUI(page, {
      name: clientName,
      email: `${api.uniqueName('ultimate-client')}@local.dev`,
    });

    const client = (await adminApi.get<Client[]>('/clients', {
      query: { search: clientName, limit: 10, offset: 0 },
    }))[0];
    expect(client?.client_id).toBeTruthy();

    await adminSession.goto(page, '/admin/users');
    await createUserFromAdminDialog(page, {
      name: api.uniqueName('ultimate-manager'),
      email: managerEmail,
      userType: 'medido_onboarding_manager',
    });
    await createUserFromAdminDialog(page, {
      name: api.uniqueName('ultimate-client-admin'),
      email: clientAdminEmail,
      userType: 'client_admin',
      clientName,
    });
    await createUserFromAdminDialog(page, {
      name: api.uniqueName('ultimate-member-one'),
      email: memberOneEmail,
      userType: 'client_member',
      clientName,
    });
    await createUserFromAdminDialog(page, {
      name: api.uniqueName('ultimate-member-two'),
      email: memberTwoEmail,
      userType: 'client_member',
      clientName,
    });

    const users = await adminApi.get<User[]>('/users', {
      query: { search: 'ultimate-', limit: 200, offset: 0 },
    });
    const manager = users.find((user) => user.email === managerEmail);
    const memberOne = users.find((user) => user.email === memberOneEmail);
    const memberTwo = users.find((user) => user.email === memberTwoEmail);
    expect(manager?.roles).toEqual(['medido_onboarding_manager']);
    expect(memberOne?.roles).toEqual(['client_member']);
    expect(memberTwo?.roles).toEqual(['client_member']);

    await loginAs(page, managerEmail);
    await createTemplateAsManagerUI(page, templateName);

    const template = (await adminApi.get<OnboardingTemplate[]>('/onboarding-templates', {
      query: { search: templateName, limit: 10, offset: 0 },
    }))[0];
    expect(template?.status).toBe('published');

    await page.goto(`/onboarding-manager/clients/${client.client_id}`);
    await page.getByLabel('Published template').selectOption({ label: `${templateName} v1` });
    await page.getByRole('button', { name: 'Start Onboarding' }).click();
    await expect(page.getByRole('status')).toContainText('Onboarding started');

    const managerApi = api.forUser(manager!.user_id);
    const instances = await managerApi.get<OnboardingInstance[]>('/onboarding-instances', {
      query: { search: clientName, limit: 20, offset: 0 },
    });
    const instance = instances.find((item) => item.client_id === client.client_id);
    expect(instance?.instance_id).toBeTruthy();

    await loginAs(page, clientAdminEmail);
    await page.goto('/account-manager');
    await expect(page.getByRole('heading', { name: 'Your Step Workspace' })).toBeVisible();

    for (const [phaseName, stepName, assignee] of [
      ['Discovery', 'Upload requirements packet', memberOne!],
      ['Discovery', 'Validate primary contacts', memberTwo!],
      ['Security Review', 'Submit security questionnaire', memberOne!],
      ['Security Review', 'Confirm access roles', memberTwo!],
    ] as const) {
      const stepWorkspace = await selectStep(page, stepName, phaseName);
      await assignSelectedStepToMember(stepWorkspace, assignee);
      await expect(page.getByRole('status')).toContainText('Task owner assigned');
      await expect(stepWorkspace).toContainText(assignee.name);
    }

    await loginAs(page, memberOneEmail);
    await page.goto('/viewers');
    let stepWorkspace = await selectStep(page, 'Upload requirements packet');
    await stepWorkspace.locator('input[type="file"]').setInputFiles({
      name: 'requirements-packet.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('requirements packet evidence'),
    });
    await expect(page.getByRole('status')).toContainText('Attachment uploaded');
    await updateSelectedStepStatus(page, stepWorkspace, 'completed');

    await loginAs(page, memberTwoEmail);
    await page.goto('/viewers');
    stepWorkspace = await selectStep(page, 'Validate primary contacts');
    await updateSelectedStepStatus(page, stepWorkspace, 'in_progress');

    await loginAs(page, clientAdminEmail);
    await page.goto('/account-manager');
    stepWorkspace = await selectStep(page, 'Validate primary contacts', 'Discovery');
    await stepWorkspace.getByRole('button', { name: /View Blockers/ }).click();
    await page.getByPlaceholder('blocker title').fill('Waiting on final contact list');
    await page.getByPlaceholder('description (optional)').fill('Client operations team is validating the escalation owner.');
    await page.getByRole('button', { name: 'Create Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker added');
    await expect(page.getByText('Waiting on final contact list').first()).toBeVisible();
    await page.getByPlaceholder('resolution notes').fill('Escalation owner confirmed by client operations.');
    await page.getByRole('button', { name: 'Close Blocker' }).click();
    await expect(page.getByRole('status')).toContainText('Blocker closed');
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await loginAs(page, memberTwoEmail);
    await page.goto('/viewers');
    stepWorkspace = await selectStep(page, 'Validate primary contacts');
    await updateSelectedStepStatus(page, stepWorkspace, 'completed');

    await loginAs(page, memberOneEmail);
    await page.goto('/viewers');
    stepWorkspace = await selectStep(page, 'Submit security questionnaire', 'Security Review');
    await updateSelectedStepStatus(page, stepWorkspace, 'submitted');

    await loginAs(page, managerEmail);
    await page.goto('/onboarding-manager');
    const approvalRow = page.locator('.list-row').filter({ hasText: 'Submit security questionnaire' }).first();
    await expect(approvalRow).toBeVisible();
    await approvalRow.getByPlaceholder('notes (optional)').fill('Please include the updated SOC2 response before approval.');
    await approvalRow.getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByRole('status')).toContainText('Step rejected');
    await expect(page.getByText('Submit security questionnaire')).toHaveCount(0);

    await loginAs(page, memberOneEmail);
    await page.goto('/viewers');
    stepWorkspace = await selectStep(page, 'Submit security questionnaire', 'Security Review');
    await updateSelectedStepStatus(page, stepWorkspace, 'submitted');

    await loginAs(page, managerEmail);
    await page.goto('/onboarding-manager');
    const resubmittedApprovalRow = page.locator('.list-row').filter({ hasText: 'Submit security questionnaire' }).first();
    await expect(resubmittedApprovalRow).toBeVisible();
    await resubmittedApprovalRow.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('status')).toContainText('Step approved');

    await loginAs(page, memberTwoEmail);
    await page.goto('/viewers');
    stepWorkspace = await selectStep(page, 'Confirm access roles', 'Security Review');
    await updateSelectedStepStatus(page, stepWorkspace, 'completed');

    let completed: OnboardingInstanceDetail | undefined;
    await expect.poll(async () => {
      completed = await adminApi.get<OnboardingInstanceDetail>(`/onboarding-instances/${instance!.instance_id}`);
      return completed.onboarding_instance.status;
    }).toBe('completed');
    expect(completed).toBeTruthy();
    expect(completed!.onboarding_instance.status).toBe('completed');
    expect(completed!.progress?.completed_tasks).toBe(completed!.progress?.total_tasks);
    expect(completed!.progress?.task_completion_percent).toBe(100);
  });
});

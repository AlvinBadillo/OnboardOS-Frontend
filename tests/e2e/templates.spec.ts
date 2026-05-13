import { expect, test } from '../fixtures/test';

type OnboardingTemplate = {
  template_id: string;
  name: string;
  status?: string;
  version: number;
  phases: Array<{
    phase_template_id: string;
    name: string;
    description?: string | null;
    tasks: Array<{
      step_template_id: string;
      name: string;
    }>;
  }>;
};

test.describe('template, phase, and step management', () => {
  test('creates and publishes a template from the templates workspace', async ({
    page,
    adminSession,
    api,
  }) => {
    const templateName = api.uniqueName('template');
    const createTemplateCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('button', { name: 'Create Template' }) });

    await adminSession.goto(page, '/admin/templates/new');

    await createTemplateCard.getByLabel('Name *', { exact: true }).fill(templateName);
    await createTemplateCard.getByLabel('Status').selectOption('draft');
    await createTemplateCard.getByLabel('Phase Name *').fill('Kickoff');
    await createTemplateCard.getByLabel('Task Name').fill('Schedule kickoff');
    await createTemplateCard.getByRole('button', { name: 'Create Template' }).click();

    await expect(page.getByRole('status')).toContainText('Template created');

    await page.goto('/admin/templates');
    await page.getByPlaceholder('Search templates by name').fill(templateName);
    await expect(page.getByText(templateName, { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Publish' }).first().click();

    await expect(page.getByRole('status')).toContainText('Template published');
    await expect(page.getByText(/status: published/i)).toBeVisible();
  });

  test('allows onboarding managers to create templates from the template workspace', async ({
    page,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const templateName = api.uniqueName('manager-template');
    const createTemplateCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('button', { name: 'Create Template' }) });

    await medidoOnboardingManagerSession.goto(page, '/onboarding-manager/templates/new');

    await expect(page.locator('.sidebar').getByRole('link', { name: /Templates/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /Dashboard/i })).toHaveCount(0);
    await createTemplateCard.getByLabel('Name *', { exact: true }).fill(templateName);
    await createTemplateCard.getByLabel('Status').selectOption('draft');
    await createTemplateCard.getByLabel('Phase Name *').fill('Manager Kickoff');
    await createTemplateCard.getByLabel('Task Name').fill('Manager-created task');
    await createTemplateCard.getByRole('button', { name: 'Create Template' }).click();

    await expect(page.getByRole('status')).toContainText('Template created');

    await page.goto('/onboarding-manager/templates');
    await page.getByPlaceholder('Search templates by name').fill(templateName);
    await expect(page.getByText(templateName, { exact: true })).toBeVisible();
  });

  test('creates a template from scratch with a reused phase and a reused step', async ({
    page,
    adminSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const reusablePhaseName = api.uniqueName('reusable-phase');
    const reusablePhaseStepName = api.uniqueName('reusable-phase-step');
    const reusableStepName = api.uniqueName('reusable-step');
    const templateName = api.uniqueName('template-with-reuse');
    const firstNewPhaseName = api.uniqueName('new-phase-one');
    const secondNewPhaseName = api.uniqueName('new-phase-two');
    const firstNewTaskName = api.uniqueName('new-task-one');
    const secondNewTaskName = api.uniqueName('new-task-two');

    const sourceTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('reuse-source-template'),
        status: 'draft',
        phases: [
          {
            name: reusablePhaseName,
            description: 'Reusable phase description',
            tasks: [
              {
                name: reusablePhaseStepName,
                description: 'Reusable phase task description',
                is_mandatory: true,
              },
            ],
          },
          {
            name: 'Reusable Step Source Phase',
            tasks: [
              {
                name: reusableStepName,
                description: 'Reusable step description',
                is_mandatory: true,
                requires_attachment: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const reusablePhaseId = sourceTemplate.phases[0].phase_template_id;
    const reusableStepId = sourceTemplate.phases[1].tasks[0].step_template_id;
    const createTemplateCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('button', { name: 'Create Template' }) });

    await adminSession.goto(page, '/admin/templates/new');

    await createTemplateCard.getByLabel('Name *', { exact: true }).fill(templateName);
    await createTemplateCard.getByLabel('Status').selectOption('draft');

    const phasePanels = createTemplateCard.locator('.panel').filter({
      has: page.getByLabel('Phase Name *', { exact: true }),
    });
    const firstPhasePanel = phasePanels.first();
    await firstPhasePanel.getByLabel('Phase Name *', { exact: true }).fill(firstNewPhaseName);
    await firstPhasePanel.getByLabel('Phase Description').fill('First new phase description');
    await firstPhasePanel.getByLabel('Task Name').fill(firstNewTaskName);
    await firstPhasePanel.getByLabel('Task Description').fill('First new task description');
    await firstPhasePanel.getByLabel('Reuse Existing Step').selectOption(reusableStepId);
    await firstPhasePanel.getByRole('button', { name: 'Reuse Step' }).click();
    await expect(page.getByRole('status')).toContainText('Step reused');
    await expect(firstPhasePanel).toContainText(reusableStepName);

    await createTemplateCard.getByRole('button', { name: 'Add Phase' }).click();
    const secondPhasePanel = phasePanels.nth(1);
    await secondPhasePanel.getByLabel('Phase Name *', { exact: true }).fill(secondNewPhaseName);
    await secondPhasePanel.getByLabel('Phase Description').fill('Second new phase description');
    await secondPhasePanel.getByLabel('Task Name').fill(secondNewTaskName);

    await createTemplateCard.getByLabel('Reuse Existing Phase').selectOption(reusablePhaseId);
    await createTemplateCard.getByRole('button', { name: 'Reuse Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Phase reused');

    await createTemplateCard.getByRole('button', { name: 'Create Template' }).click();
    await expect(page.getByRole('status')).toContainText('Template created');

    await page.goto('/admin/templates');
    await page.getByPlaceholder('Search templates by name').fill(templateName);
    const createdRow = page.locator('.list-row').filter({ has: page.getByText(templateName, { exact: true }) }).first();
    await expect(createdRow).toBeVisible();
    await createdRow.click();

    const phasesCard = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Phases and Tasks' }) });
    await expect(phasesCard.locator('[data-phase-id]')).toHaveCount(3);

    const reusedPhasePanel = phasesCard.locator('[data-phase-id]').filter({
      has: page.getByText(reusablePhaseName, { exact: true }),
    });
    await expect(reusedPhasePanel).toBeVisible();
    await reusedPhasePanel.getByRole('button', { name: `Preview phase ${reusablePhaseName}` }).click();
    await expect(page.getByRole('dialog')).toContainText(reusablePhaseStepName);
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    const firstNewPhasePanel = phasesCard.locator('[data-phase-id]').filter({
      has: page.getByText(firstNewPhaseName, { exact: true }),
    });
    await firstNewPhasePanel.getByRole('button', { name: `Preview phase ${firstNewPhaseName}` }).click();
    await expect(page.getByRole('dialog')).toContainText(firstNewTaskName);
    await expect(page.getByRole('dialog')).toContainText(reusableStepName);
    await page.getByRole('button', { name: 'Close', exact: true }).click();
  });

  test('edits published template metadata by cloning into a new draft version', async ({
    page,
    adminSession,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const publishedTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('published-metadata-template'),
        status: 'published',
        category: 'general',
        phases: [
          {
            name: 'Kickoff',
            tasks: [
              {
                name: 'Schedule kickoff',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const updatedName = api.uniqueName('published-metadata-template-updated');
    const updatedCategory = 'enterprise';

    await adminSession.goto(page, `/admin/templates/${publishedTemplate.template_id}`);

    const metadataCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Template Metadata' }) });
    await metadataCard.getByRole('button', { name: 'Edit' }).click();

    const metadataModal = page
      .locator('.modal-card')
      .filter({ has: page.getByRole('heading', { name: 'Edit Template Metadata' }) });
    await metadataModal.getByLabel('Name').fill(updatedName);
    await metadataModal.getByLabel('Category').fill(updatedCategory);
    await metadataModal.getByRole('button', { name: 'Save Template' }).click();

    await expect(page.getByRole('status')).toContainText('Template updated');
    await expect(page.getByRole('heading', { name: new RegExp(updatedName) })).toBeVisible();
    await expect(page.locator('.workspace-hero-description')).toContainText('Version 2');
    await expect(page.locator('.workspace-hero-description')).toContainText(`category: ${updatedCategory}`);
    await expect.poll(() => page.url().endsWith(`/admin/templates/${publishedTemplate.template_id}`)).toBeFalsy();
  });

  test('shows a clear validation error when template metadata is invalid', async ({
    page,
    adminSession,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const draftTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('draft-metadata-template'),
        status: 'draft',
        category: 'general',
        phases: [
          {
            name: 'Kickoff',
            tasks: [
              {
                name: 'Schedule kickoff',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, `/admin/templates/${draftTemplate.template_id}`);

    const metadataCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Template Metadata' }) });
    await metadataCard.getByRole('button', { name: 'Edit' }).click();

    const metadataModal = page
      .locator('.modal-card')
      .filter({ has: page.getByRole('heading', { name: 'Edit Template Metadata' }) });
    await metadataModal.getByLabel('Name').fill('');
    await metadataModal.getByRole('button', { name: 'Save Template' }).click();

    await expect(page.getByRole('status')).toContainText('Validation failed');
    await expect(page.getByRole('status')).toContainText('template name is required');
    await expect(page.getByRole('heading', { name: new RegExp(draftTemplate.name) })).toBeVisible();
  });

  test('adds a phase, reuses a phase, creates a step, and reorders phases from template detail', async ({
    page,
    adminSession,
    medidoOnboardingManagerSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const sourceTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('source-template'),
        status: 'draft',
        phases: [
          {
            name: 'Source Phase',
            tasks: [
              {
                name: 'Source Step',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const targetTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('target-template'),
        status: 'draft',
        phases: [
          {
            name: 'Initial Phase',
            tasks: [
              {
                name: 'Initial Step',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    await adminSession.goto(page, '/admin/templates');
    await page.getByPlaceholder('Search templates by name').fill(targetTemplate.name);
    const targetRow = page.locator('.list-row').filter({ has: page.getByText(targetTemplate.name) }).first();
    await expect(targetRow).toBeVisible();
    await targetRow.click();
    await expect(page).toHaveURL(new RegExp(`/admin/templates/${targetTemplate.template_id}$`));

    await page.getByRole('heading', { name: targetTemplate.name }).waitFor();

    const phasesCard = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Phases and Tasks' }) });
    await phasesCard.locator('.panel').first().getByRole('button', { name: 'Preview phase Initial Phase' }).click();
    await expect(page.getByRole('dialog')).toContainText('Initial Step');
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await phasesCard.getByRole('button', { name: 'Create Phase' }).click();
    const createPhaseModal = page.locator('.modal-card').filter({ has: page.getByRole('heading', { name: 'Create Phase' }) });
    await expect(createPhaseModal).toBeVisible();
    await createPhaseModal.getByLabel('Name *', { exact: true }).fill('Added Phase');
    await createPhaseModal.getByLabel('Description', { exact: true }).fill('Phase description created from template detail');
    await createPhaseModal.getByLabel('Task Name').fill('Added Step');
    await createPhaseModal.getByRole('button', { name: 'Add Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Phase added');

    const reuseSection = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Reuse Phase' }) });
    await reuseSection.getByLabel('Reusable phase source *').selectOption(sourceTemplate.phases[0].phase_template_id);
    await reuseSection.getByRole('button', { name: 'Reuse Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Phase reused');

    await phasesCard.getByRole('button', { name: 'Create Step' }).click();
    await expect(page.locator('.modal-card').filter({ has: page.getByRole('heading', { name: 'Create Step' }) })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await phasesCard.locator('[data-phase-id]').filter({ has: page.getByText('Added Phase', { exact: true }) }).getByRole('button', { name: 'Preview phase Added Phase' }).click();
    await expect(page.getByRole('dialog')).toContainText('Phase description created from template detail');
    await page.getByRole('button', { name: 'Add Step Here' }).click();

    const createStepModal = page.locator('.modal-card').filter({ has: page.getByRole('heading', { name: 'Create Step' }) });
    const addedFromDetailName = api.uniqueName('template-detail-step');
    await createStepModal.getByLabel('Step Name *').fill(addedFromDetailName);
    await createStepModal.getByRole('button', { name: 'Add Step' }).click();
    await expect(page.getByRole('status')).toContainText('Step added');

    await phasesCard.locator('[data-phase-id]').filter({ has: page.getByText('Added Phase', { exact: true }) }).getByRole('button', { name: 'Preview phase Added Phase' }).click();
    await expect(page.getByRole('dialog')).toContainText(addedFromDetailName);
    await page
      .getByRole('dialog')
      .locator('.list-row')
      .filter({ hasText: addedFromDetailName })
      .getByRole('link', { name: 'Details' })
      .click();
    await expect(page).toHaveURL(/\/admin\/steps\/[^/]+$/);
    await expect(page.getByRole('heading', { name: addedFromDetailName })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('heading', { name: targetTemplate.name })).toBeVisible();

    await phasesCard.locator('[data-phase-id]').filter({ has: page.getByText('Added Phase', { exact: true }) }).getByRole('button', { name: 'Preview phase Added Phase' }).click();
    page.once('dialog', (dialog) => dialog.accept());
    await page
      .getByRole('dialog')
      .locator('.list-row')
      .filter({ hasText: addedFromDetailName })
      .getByRole('button', { name: 'Delete' })
      .click();
    await expect(page.getByRole('status')).toContainText('Step template deleted');
    await expect(page.getByRole('dialog')).not.toContainText(addedFromDetailName);
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    const phasePanels = phasesCard.locator('[data-phase-id]');
    await expect(phasePanels).toHaveCount(3);
    await phasePanels
      .filter({ has: page.getByText('Added Phase', { exact: true }) })
      .getByRole('button', { name: 'Up' })
      .click();
    await page.getByRole('button', { name: 'Save Phase Order' }).click();

    await expect(page.getByRole('status')).toContainText('Phase order updated');
    await expect(phasePanels.first().locator('.template-flow-node-title')).toHaveText('Added Phase');
  });

  test('updates, reuses, reorders, and navigates steps from phase and step catalog pages', async ({
    page,
    adminSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const catalogTemplateName = api.uniqueName('catalog-template');
    const catalogSourceName = api.uniqueName('catalog-source');
    const catalogPhaseName = api.uniqueName('catalog-phase');
    const updatedCatalogPhaseName = api.uniqueName('catalog-phase-updated');
    const stepOneName = api.uniqueName('step-one');
    const editedStepName = api.uniqueName('step-one-edited');
    const editedStepDescription = `Updated reusable instructions for ${editedStepName}.`;
    const stepTwoName = api.uniqueName('step-two');
    const addedStepName = api.uniqueName('added-catalog-step');
    const directPhaseName = api.uniqueName('direct-catalog-phase');
    const directPhaseDescription = `Created directly from the phase catalog for ${directPhaseName}.`;
    const directPhaseSeedStepName = api.uniqueName('direct-catalog-seed-step');
    const directStepName = api.uniqueName('direct-catalog-step');
    const directStepDescription = `Created directly from the step catalog for ${directStepName}.`;
    const reusableStepName = api.uniqueName('reusable-step');
    const template = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: catalogTemplateName,
        status: 'draft',
        phases: [
          {
            name: catalogPhaseName,
            tasks: [
              {
                name: stepOneName,
                is_mandatory: true,
              },
              {
                name: stepTwoName,
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const source = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: catalogSourceName,
        status: 'draft',
        phases: [
          {
            name: 'Source Phase',
            tasks: [
              {
                name: reusableStepName,
                is_mandatory: true,
                requires_attachment: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const phaseId = template.phases[0].phase_template_id;
    const reusableStepId = source.phases[0].tasks[0].step_template_id;

    await adminSession.goto(page, '/admin/phases');
    await page.getByRole('button', { name: 'Create Phase' }).click();
    const createPhaseDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Create Phase' }),
    });
    await expect(createPhaseDialog).toBeVisible();
    await createPhaseDialog.getByLabel('Template *').selectOption(template.template_id);
    await createPhaseDialog.getByLabel('Name *', { exact: true }).fill(directPhaseName);
    await createPhaseDialog.getByLabel('Description', { exact: true }).fill(directPhaseDescription);
    await createPhaseDialog.getByLabel('Task Name').fill(directPhaseSeedStepName);
    await createPhaseDialog.getByRole('button', { name: 'Add Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Phase added');
    await expect(createPhaseDialog).toBeHidden();
    await page.getByPlaceholder('Search phase/template').fill(directPhaseName);
    await expect(page.locator('.list-row').filter({ hasText: directPhaseName }).first()).toContainText(directPhaseDescription);

    await page.goto('/admin/steps');
    await page.getByRole('button', { name: 'Create Step' }).click();
    const createStepDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Create Step' }),
    });
    await expect(createStepDialog).toBeVisible();
    await createStepDialog.getByLabel('Phase *').selectOption(phaseId);
    await createStepDialog.getByLabel('Step Name *').fill(directStepName);
    await createStepDialog.getByLabel('Step Description').fill(directStepDescription);
    await createStepDialog.getByRole('button', { name: 'Add Step' }).click();
    await expect(page.getByRole('status')).toContainText('Step added');
    await expect(createStepDialog).toBeHidden();
    await page.getByPlaceholder('Search step/template/phase').fill(directStepName);
    await expect(page.locator('.list-row').filter({ hasText: directStepName }).first()).toContainText(directStepDescription);

    await adminSession.goto(page, `/admin/phases/${phaseId}`);
    await expect(page.getByRole('heading', { name: catalogPhaseName })).toBeVisible();

    const editPhaseCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Edit Phase Template' }) });
    await editPhaseCard.getByLabel('Name', { exact: true }).fill(updatedCatalogPhaseName);
    await editPhaseCard.getByRole('button', { name: 'Save Phase' }).click();
    await expect(page.getByRole('status')).toContainText('Phase template updated');

    const addStepSection = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Add Step' }) });
    await addStepSection.getByLabel('Name *').fill(addedStepName);
    await addStepSection.getByRole('button', { name: 'Add Step' }).click();
    await expect(page.getByRole('status')).toContainText('Step added');

    const reuseStepSection = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Reuse Step' }) });
    await reuseStepSection.getByLabel('Reusable step source').selectOption(reusableStepId);
    await reuseStepSection.getByRole('button', { name: 'Reuse Step' }).click();
    await expect(page.getByRole('status')).toContainText('Step reused');

    const phaseStepRows = page.locator('article.card').filter({ has: page.getByRole('heading', { name: 'Steps in Phase' }) }).locator('.list-row');
    const addedStepRow = phaseStepRows.filter({ hasText: addedStepName }).first();
    await expect(addedStepRow).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await addedStepRow.getByRole('button', { name: 'Delete' }).click();
    await expect(page.getByRole('status')).toContainText('Step template deleted');
    await expect(phaseStepRows.filter({ hasText: addedStepName })).toHaveCount(0);

    await page.getByRole('button', { name: 'Up' }).nth(1).click();
    await page.getByRole('button', { name: 'Save Step Order' }).click();
    await expect(page.getByRole('status')).toContainText('Step order updated');

    await page.goto('/admin/steps');
    await page.getByPlaceholder('Search step/template/phase').fill(stepOneName);
    await page.getByRole('button', { name: 'Edit' }).first().click();
    const editStepDialog = page.getByRole('dialog').filter({
      has: page.getByRole('heading', { name: 'Edit Step Template' }),
    });
    await expect(editStepDialog).toBeVisible();
    await editStepDialog.getByLabel('Name', { exact: true }).fill(editedStepName);
    await editStepDialog.getByLabel('Description').fill(editedStepDescription);
    await editStepDialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('status')).toContainText('Step template updated');
    await expect(editStepDialog).toBeHidden();

    await page.getByPlaceholder('Search step/template/phase').fill(editedStepName);
    const editedStepRow = page.locator('.list-row').filter({ hasText: editedStepName }).first();
    await expect(editedStepRow).toContainText(editedStepDescription);
    await editedStepRow.locator('.inline-actions').last().getByRole('link', { name: 'Jump to Phase' }).click();
    await expect(page).toHaveURL(new RegExp(`/admin/phases/${phaseId}$`));
    await expect(page.locator('.list-row').filter({ hasText: editedStepName }).first()).toContainText(editedStepDescription);
  });

  test('deletes a step from a published phase by following the editable draft phase', async ({
    page,
    adminSession,
    api,
  }) => {
    const managerApi = await api.forRole('medido_onboarding_manager');
    const publishedTemplate = await managerApi.post<OnboardingTemplate>('/onboarding-templates', {
      body: {
        name: api.uniqueName('published-phase-delete-template'),
        status: 'published',
        phases: [
          {
            name: 'Published Phase',
            tasks: [
              {
                name: 'Published Step One',
                is_mandatory: true,
              },
              {
                name: 'Published Step Two',
                is_mandatory: true,
              },
            ],
          },
        ],
      },
      expectedStatus: 201,
    });

    const originalPhaseId = publishedTemplate.phases[0].phase_template_id;
    await adminSession.goto(page, `/admin/phases/${originalPhaseId}`);
    await expect(page.getByRole('heading', { name: 'Published Phase' })).toBeVisible();

    const stepsCard = page
      .locator('article.card')
      .filter({ has: page.getByRole('heading', { name: 'Steps in Phase' }) });
    const stepToDelete = stepsCard.locator('.list-row').filter({ hasText: 'Published Step One' }).first();
    await expect(stepToDelete).toBeVisible();

    page.once('dialog', (dialog) => dialog.accept());
    await stepToDelete.getByRole('button', { name: 'Delete' }).click();

    await expect(page.getByRole('status')).toContainText('Step template deleted');
    await expect(page).not.toHaveURL(new RegExp(`/admin/phases/${originalPhaseId}$`));
    await expect(stepsCard.locator('.list-row').filter({ hasText: 'Published Step One' })).toHaveCount(0);
    await expect(stepsCard.locator('.list-row').filter({ hasText: 'Published Step Two' })).toBeVisible();
  });
});

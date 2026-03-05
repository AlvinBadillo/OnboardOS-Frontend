import { FormEvent, useState } from 'react';

import { apiRequest } from '../../_lib/api-client';
import { defaultPhase } from '../../_lib/defaults';
import type { OnboardingTemplatePayload, PhaseDraft } from '../../_lib/types';
import TaskEditor from '../TaskEditor';

type TemplateCreateSectionProps = {
  userId: string;
  onMessage: (message: string) => void;
  onCatalogMutation: () => void;
};

export default function TemplateCreateSection({ userId, onMessage, onCatalogMutation }: TemplateCreateSectionProps) {
  const [templateName, setTemplateName] = useState('');
  const [templateStatus, setTemplateStatus] = useState<'draft' | 'published'>('draft');
  const [templatePhases, setTemplatePhases] = useState<PhaseDraft[]>([defaultPhase()]);

  async function submitTemplate(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: OnboardingTemplatePayload = {
        name: templateName,
        status: templateStatus,
        phases: templatePhases.map((phase) => ({
          name: phase.name,
          tasks: phase.tasks.map((task) => ({
            name: task.name,
            is_mandatory: task.is_mandatory,
            requires_approval: task.requires_approval,
            requires_attachment: task.requires_attachment,
          })),
        })),
      };

      const created = await apiRequest<{ template_id: string; name: string }>(
        '/onboarding-templates',
        userId,
        'POST',
        payload,
      );

      onMessage(`Onboarding template created: ${created.name} (${created.template_id})`);
      setTemplateName('');
      setTemplateStatus('draft');
      setTemplatePhases([defaultPhase()]);
      onCatalogMutation();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Template creation failed.');
    }
  }

  return (
    <article className="card">
      <h3>Create Onboarding Template</h3>
      <form className="stack" onSubmit={submitTemplate}>
        <div className="grid-2">
          <label className="field"><span>Template Name *</span><input required value={templateName} onChange={(e) => setTemplateName(e.target.value)} /></label>
          <label className="field"><span>Status</span><select value={templateStatus} onChange={(e) => setTemplateStatus(e.target.value as 'draft' | 'published')}><option value="draft">draft</option><option value="published">published</option></select></label>
        </div>

        {templatePhases.map((phase, idx) => (
          <div className="panel" key={`phase-${idx}`}>
            <div className="grid-2 align-end">
              <label className="field">
                <span>Phase Name *</span>
                <input
                  required
                  value={phase.name}
                  onChange={(e) => {
                    const updated = [...templatePhases];
                    updated[idx] = { ...phase, name: e.target.value };
                    setTemplatePhases(updated);
                  }}
                />
              </label>
              {templatePhases.length > 1 && (
                <button type="button" className="button button-ghost" onClick={() => setTemplatePhases(templatePhases.filter((_, i) => i !== idx))}>
                  Remove Phase
                </button>
              )}
            </div>
            <TaskEditor
              tasks={phase.tasks}
              onChange={(tasks) => {
                const updated = [...templatePhases];
                updated[idx] = { ...phase, tasks };
                setTemplatePhases(updated);
              }}
              prefix={`template-phase-${idx}`}
            />
          </div>
        ))}

        <div className="inline-actions">
          <button type="button" className="button button-secondary" onClick={() => setTemplatePhases([...templatePhases, defaultPhase()])}>Add Phase</button>
          <button className="button button-primary" type="submit">Create Template</button>
        </div>
      </form>
    </article>
  );
}

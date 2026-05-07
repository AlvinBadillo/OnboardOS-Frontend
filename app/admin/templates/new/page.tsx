'use client';

import Link from 'next/link';
import { FormEvent, useState } from 'react';

import { AdminPageIntro } from '../../../../components/admin/admin-primitives';
import TemplateTaskEditor from '../../../../components/admin/template-task-editor';
import { useDevUser } from '../../../../components/providers/dev-user-context';
import { useToast } from '../../../../components/providers/toast-context';
import { apiRequest, normalizeErrorMessage } from '../../../../lib/api';
import { CreateOnboardingTemplatePayload, CreateTemplatePhasePayload } from '../../../../types';

const defaultPhase = (): CreateTemplatePhasePayload => ({
  name: '',
  description: '',
  tasks: [
    {
      name: '',
      description: '',
      is_mandatory: true,
      requires_approval: false,
      requires_attachment: false,
    },
  ],
});

export default function CreateTemplatePage() {
  const { userId } = useDevUser();
  const { notify } = useToast();

  const [name, setName] = useState('');
  const [status, setStatus] = useState<'draft' | 'published'>('draft');
  const [phases, setPhases] = useState<CreateTemplatePhasePayload[]>([defaultPhase()]);

  async function submit(event: FormEvent) {
    event.preventDefault();

    const payload: CreateOnboardingTemplatePayload = {
      name,
      status,
      phases,
    };

    try {
      const created = await apiRequest<{ template_id: string; name: string }>({
        path: '/onboarding-templates',
        method: 'POST',
        userId,
        body: payload,
      });
      notify({ kind: 'success', title: 'Template created', description: `${created.name} (${created.template_id})` });
      setName('');
      setStatus('draft');
      setPhases([defaultPhase()]);
    } catch (error) {
      const msg = normalizeErrorMessage(error);
      notify({ kind: 'error', title: msg.title, description: msg.description });
    }
  }

  return (
    <section className="stack">
      <AdminPageIntro
        label="Template Builder"
        title="Create Onboarding Template"
        description="Compose the draft or published template structure here, then expand it later from the template workspace."
        actions={<Link href="/admin/templates" className="button button-secondary">Back</Link>}
      />

      <article className="card workspace-section">
        <form className="stack" onSubmit={submit}>
          <div className="grid-2">
            <label className="field"><span>Name *</span><input required value={name} onChange={(e) => setName(e.target.value)} /></label>
            <label className="field"><span>Status</span><select value={status} onChange={(e) => setStatus(e.target.value as 'draft' | 'published')}><option value="draft">draft</option><option value="published">published</option></select></label>
          </div>

          {phases.map((phase, index) => (
            <div key={`phase-${index}`} className="panel">
              <div className="inline-actions spread">
                <label className="field" style={{ width: '100%' }}>
                  <span>Phase Name *</span>
                  <input
                    required
                    value={phase.name}
                    onChange={(event) => {
                      const copy = [...phases];
                      copy[index] = { ...phase, name: event.target.value };
                      setPhases(copy);
                    }}
                  />
                </label>
                {phases.length > 1 ? <button type="button" className="button button-ghost" onClick={() => setPhases(phases.filter((_, idx) => idx !== index))}>Remove Phase</button> : null}
              </div>

              <label className="field">
                <span>Phase Description</span>
                <textarea
                  rows={3}
                  value={phase.description || ''}
                  onChange={(event) => {
                    const copy = [...phases];
                    copy[index] = { ...phase, description: event.target.value };
                    setPhases(copy);
                  }}
                />
              </label>

              <TemplateTaskEditor
                tasks={phase.tasks}
                onChange={(tasks) => {
                  const copy = [...phases];
                  copy[index] = { ...phase, tasks };
                  setPhases(copy);
                }}
                prefix={`create-template-${index}`}
              />
            </div>
          ))}

          <div className="inline-actions">
            <button type="button" className="button button-secondary" onClick={() => setPhases([...phases, defaultPhase()])}>Add Phase</button>
            <button className="button button-primary" type="submit">Create Template</button>
          </div>
        </form>
      </article>
    </section>
  );
}

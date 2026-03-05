import { FormEvent, useState } from 'react';

import { apiRequest } from '../../_lib/api-client';
import { defaultTask } from '../../_lib/defaults';
import type { StepFlags, TaskDraft } from '../../_lib/types';
import TaskEditor from '../TaskEditor';

type PhaseOperationsSectionProps = {
  userId: string;
  onMessage: (message: string) => void;
  onCatalogMutation: () => void;
};

export default function PhaseOperationsSection({ userId, onMessage, onCatalogMutation }: PhaseOperationsSectionProps) {
  const [targetTemplateIdForPhase, setTargetTemplateIdForPhase] = useState('');
  const [newPhaseName, setNewPhaseName] = useState('');
  const [newPhaseOrder, setNewPhaseOrder] = useState('');
  const [newPhaseTasks, setNewPhaseTasks] = useState<TaskDraft[]>([defaultTask()]);

  const [phaseReuseTemplateId, setPhaseReuseTemplateId] = useState('');
  const [sourcePhaseTemplateId, setSourcePhaseTemplateId] = useState('');
  const [phaseReuseOrder, setPhaseReuseOrder] = useState('');

  async function submitPhaseToTemplate(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: {
        name: string;
        phase_order?: number;
        tasks: Array<{ name: string } & StepFlags>;
      } = {
        name: newPhaseName,
        tasks: newPhaseTasks.map((task) => ({
          name: task.name,
          is_mandatory: task.is_mandatory,
          requires_approval: task.requires_approval,
          requires_attachment: task.requires_attachment,
        })),
      };

      if (newPhaseOrder) payload.phase_order = Number(newPhaseOrder);

      await apiRequest(`/onboarding-templates/${targetTemplateIdForPhase}/phases`, userId, 'POST', payload);

      onMessage('Phase created successfully.');
      setNewPhaseName('');
      setNewPhaseOrder('');
      setNewPhaseTasks([defaultTask()]);
      onCatalogMutation();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Phase creation failed.');
    }
  }

  async function submitReusePhase(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: { source_phase_template_id: string; phase_order?: number } = {
        source_phase_template_id: sourcePhaseTemplateId,
      };
      if (phaseReuseOrder) payload.phase_order = Number(phaseReuseOrder);

      await apiRequest(
        `/onboarding-templates/${phaseReuseTemplateId}/phases/reuse`,
        userId,
        'POST',
        payload,
      );

      onMessage('Phase reused successfully.');
      setSourcePhaseTemplateId('');
      setPhaseReuseOrder('');
      onCatalogMutation();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Phase reuse failed.');
    }
  }

  return (
    <>
      <article className="card">
        <h3>Add Phase to Template</h3>
        <form className="stack" onSubmit={submitPhaseToTemplate}>
          <div className="grid-3">
            <label className="field"><span>Target Template ID *</span><input required value={targetTemplateIdForPhase} onChange={(e) => setTargetTemplateIdForPhase(e.target.value)} /></label>
            <label className="field"><span>Phase Name *</span><input required value={newPhaseName} onChange={(e) => setNewPhaseName(e.target.value)} /></label>
            <label className="field"><span>Phase Order (optional)</span><input type="number" min={1} value={newPhaseOrder} onChange={(e) => setNewPhaseOrder(e.target.value)} /></label>
          </div>
          <TaskEditor tasks={newPhaseTasks} onChange={setNewPhaseTasks} prefix="new-phase" />
          <button className="button button-primary" type="submit">Add Phase</button>
        </form>
      </article>

      <article className="card">
        <h3>Reuse Phase in Template</h3>
        <form className="grid-3" onSubmit={submitReusePhase}>
          <label className="field"><span>Target Template ID *</span><input required value={phaseReuseTemplateId} onChange={(e) => setPhaseReuseTemplateId(e.target.value)} /></label>
          <label className="field"><span>Source Phase Template ID *</span><input required value={sourcePhaseTemplateId} onChange={(e) => setSourcePhaseTemplateId(e.target.value)} /></label>
          <label className="field"><span>Phase Order (optional)</span><input type="number" min={1} value={phaseReuseOrder} onChange={(e) => setPhaseReuseOrder(e.target.value)} /></label>
          <div className="inline-actions span-3"><button className="button button-primary" type="submit">Reuse Phase</button></div>
        </form>
      </article>
    </>
  );
}

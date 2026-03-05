import { FormEvent, useState } from 'react';

import { apiRequest } from '../../_lib/api-client';
import type { StepFlags } from '../../_lib/types';

type StepOperationsSectionProps = {
  userId: string;
  onMessage: (message: string) => void;
  onCatalogMutation: () => void;
};

export default function StepOperationsSection({ userId, onMessage, onCatalogMutation }: StepOperationsSectionProps) {
  const [targetPhaseTemplateIdForStep, setTargetPhaseTemplateIdForStep] = useState('');
  const [newStepName, setNewStepName] = useState('');
  const [newStepOrder, setNewStepOrder] = useState('');
  const [newStepFlags, setNewStepFlags] = useState<Required<StepFlags>>({
    is_mandatory: true,
    requires_approval: false,
    requires_attachment: false,
  });

  const [targetPhaseTemplateForStepReuse, setTargetPhaseTemplateForStepReuse] = useState('');
  const [sourceStepTemplateId, setSourceStepTemplateId] = useState('');
  const [stepReuseOrder, setStepReuseOrder] = useState('');

  async function submitStepToPhase(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: { name: string; step_order?: number } & StepFlags = {
        name: newStepName,
        ...newStepFlags,
      };
      if (newStepOrder) payload.step_order = Number(newStepOrder);

      await apiRequest(`/phase-templates/${targetPhaseTemplateIdForStep}/steps`, userId, 'POST', payload);

      onMessage('Step created successfully.');
      setNewStepName('');
      setNewStepOrder('');
      setNewStepFlags({ is_mandatory: true, requires_approval: false, requires_attachment: false });
      onCatalogMutation();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Step creation failed.');
    }
  }

  async function submitReuseStep(event: FormEvent) {
    event.preventDefault();

    try {
      const payload: { source_step_template_id: string; step_order?: number } = {
        source_step_template_id: sourceStepTemplateId,
      };
      if (stepReuseOrder) payload.step_order = Number(stepReuseOrder);

      await apiRequest(
        `/phase-templates/${targetPhaseTemplateForStepReuse}/steps/reuse`,
        userId,
        'POST',
        payload,
      );

      onMessage('Step reused successfully.');
      setSourceStepTemplateId('');
      setStepReuseOrder('');
      onCatalogMutation();
    } catch (error) {
      onMessage(error instanceof Error ? error.message : 'Step reuse failed.');
    }
  }

  return (
    <>
      <article className="card">
        <h3>Add Step to Phase Template</h3>
        <form className="stack" onSubmit={submitStepToPhase}>
          <div className="grid-3">
            <label className="field"><span>Target Phase Template ID *</span><input required value={targetPhaseTemplateIdForStep} onChange={(e) => setTargetPhaseTemplateIdForStep(e.target.value)} /></label>
            <label className="field"><span>Step Name *</span><input required value={newStepName} onChange={(e) => setNewStepName(e.target.value)} /></label>
            <label className="field"><span>Step Order (optional)</span><input type="number" min={1} value={newStepOrder} onChange={(e) => setNewStepOrder(e.target.value)} /></label>
          </div>
          <div className="checkbox-row">
            <label><input type="checkbox" checked={newStepFlags.is_mandatory} onChange={(e) => setNewStepFlags({ ...newStepFlags, is_mandatory: e.target.checked })} /> Mandatory</label>
            <label><input type="checkbox" checked={newStepFlags.requires_approval} onChange={(e) => setNewStepFlags({ ...newStepFlags, requires_approval: e.target.checked })} /> Requires Approval</label>
            <label><input type="checkbox" checked={newStepFlags.requires_attachment} onChange={(e) => setNewStepFlags({ ...newStepFlags, requires_attachment: e.target.checked })} /> Requires Attachment</label>
          </div>
          <button className="button button-primary" type="submit">Add Step</button>
        </form>
      </article>

      <article className="card">
        <h3>Reuse Step in Phase Template</h3>
        <form className="grid-3" onSubmit={submitReuseStep}>
          <label className="field"><span>Target Phase Template ID *</span><input required value={targetPhaseTemplateForStepReuse} onChange={(e) => setTargetPhaseTemplateForStepReuse(e.target.value)} /></label>
          <label className="field"><span>Source Step Template ID *</span><input required value={sourceStepTemplateId} onChange={(e) => setSourceStepTemplateId(e.target.value)} /></label>
          <label className="field"><span>Step Order (optional)</span><input type="number" min={1} value={stepReuseOrder} onChange={(e) => setStepReuseOrder(e.target.value)} /></label>
          <div className="inline-actions span-3"><button className="button button-primary" type="submit">Reuse Step</button></div>
        </form>
      </article>
    </>
  );
}

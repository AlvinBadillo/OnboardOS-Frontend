import type { ClientCreatePayload, PhaseDraft, TaskDraft } from './types';

export const defaultTask = (): TaskDraft => ({
  name: '',
  is_mandatory: true,
  requires_approval: false,
  requires_attachment: false,
});

export const defaultPhase = (): PhaseDraft => ({
  name: '',
  tasks: [defaultTask()],
});

export const defaultClientForm = (): ClientCreatePayload => ({
  name: '',
  business_email: '',
  primary_contact_name: '',
  primary_contact_email: '',
  phone_number: '',
  country_region: 'PR',
  status: 'draft',
  confirm_duplicate: false,
});

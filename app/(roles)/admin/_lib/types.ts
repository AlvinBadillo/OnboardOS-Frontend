export type HttpMethod = 'GET' | 'POST';
export type AdminTab = 'overview' | 'clients' | 'templates' | 'catalog';

export type ApiErrorPayload = {
  error?: string;
  message?: string;
};

export type StepFlags = {
  is_mandatory?: boolean;
  requires_approval?: boolean;
  requires_attachment?: boolean;
};

export type TaskDraft = {
  name: string;
  is_mandatory: boolean;
  requires_approval: boolean;
  requires_attachment: boolean;
};

export type PhaseDraft = {
  name: string;
  tasks: TaskDraft[];
};

export type ClientCreatePayload = {
  name: string;
  business_email: string;
  primary_contact_name: string;
  primary_contact_email: string;
  phone_number: string;
  country_region: string;
  secondary_contact_name?: string;
  secondary_contact_email?: string;
  time_zone?: string;
  billing_address?: string;
  notes?: string;
  status?: 'draft' | 'active';
  confirm_duplicate?: boolean;
};

export type OnboardingTemplatePayload = {
  name: string;
  status?: 'draft' | 'published';
  phases: Array<{
    name: string;
    tasks: Array<{ name: string } & StepFlags>;
  }>;
};

export type PhaseTemplate = {
  phase_template_id: string;
  template_id: string;
  template_name: string;
  phase_order: number;
  name: string;
  step_count: number;
};

export type StepTemplate = {
  step_template_id: string;
  phase_template_id: string;
  template_id: string;
  template_name: string;
  phase_name: string;
  step_order: number;
  name: string;
  is_mandatory: boolean;
  requires_approval: boolean;
  requires_attachment: boolean;
};

export type HealthProxyResponse = {
  success: boolean;
  error?: string;
};

export type DbCheckResponse = {
  db: string;
  error?: string;
};

export type ApiMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type ApiErrorPayload = {
  error?: string;
  message?: string;
  requires_confirmation?: boolean;
  matches?: unknown[];
};

export class ApiError extends Error {
  status: number;
  payload?: ApiErrorPayload;

  constructor(status: number, message: string, payload?: ApiErrorPayload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

export type PaginatedQuery = {
  search?: string;
  limit?: number;
  offset?: number;
};

export type Client = {
  client_id: string;
  name: string;
  business_email?: string | null;
  primary_contact_name?: string | null;
  primary_contact_email?: string | null;
  phone_number?: string | null;
  country_region?: string | null;
  secondary_contact_name?: string | null;
  secondary_contact_email?: string | null;
  time_zone?: string | null;
  billing_address?: string | null;
  notes?: string | null;
  status: 'draft' | 'active' | string;
  created_by_user_id?: string;
  created_at?: string;
  updated_at?: string;
};

export type CreateClientPayload = {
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

export type TemplateTask = {
  step_template_id: string;
  step_order: number;
  name: string;
  is_mandatory: boolean;
  requires_approval: boolean;
  requires_attachment: boolean;
};

export type TemplatePhase = {
  phase_template_id: string;
  phase_order: number;
  name: string;
  tasks: TemplateTask[];
};

export type OnboardingTemplate = {
  template_id: string;
  name: string;
  version: number;
  created_at?: string;
  phases: TemplatePhase[];
};

export type CreateTemplateTaskPayload = {
  name: string;
  is_mandatory?: boolean;
  requires_approval?: boolean;
  requires_attachment?: boolean;
};

export type CreateTemplatePhasePayload = {
  name: string;
  phase_order?: number;
  tasks: CreateTemplateTaskPayload[];
};

export type CreateOnboardingTemplatePayload = {
  name: string;
  status?: 'draft' | 'published';
  phases: CreateTemplatePhasePayload[];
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

export type CreateStepPayload = {
  name: string;
  step_order?: number;
  is_mandatory?: boolean;
  requires_approval?: boolean;
  requires_attachment?: boolean;
};

export type ReorderPhasesPayload = {
  phase_template_ids: string[];
};

export type ReorderStepsPayload = {
  step_template_ids: string[];
};

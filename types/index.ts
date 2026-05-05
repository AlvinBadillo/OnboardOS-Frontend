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

export type UpdateClientPayload = {
  name?: string;
  business_email?: string;
  primary_contact_name?: string;
  primary_contact_email?: string;
  phone_number?: string;
  country_region?: string;
  secondary_contact_name?: string;
  secondary_contact_email?: string;
  time_zone?: string;
  billing_address?: string;
  notes?: string;
  status?: 'draft' | 'active';
};

export type User = {
  user_id: string;
  name: string;
  email: string;
  is_active: boolean;
  roles: string[];
  client_id?: string | null;
};

export type AuthUser = User;

export type LoginResponse = {
  user: AuthUser;
  token: string;
  expires_at: string;
};

export type CreateUserPayload = {
  name: string;
  email: string;
  password?: string;
  is_active?: boolean;
  roles?: string[];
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
  template_name?: string;
  name: string;
  version: number;
  status?: 'draft' | 'published' | string;
  category?: string;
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
  category?: string;
  phases: CreateTemplatePhasePayload[];
};

export type UpdateOnboardingTemplatePayload = {
  name?: string;
  category?: string;
};

export type StepBlocker = {
  blocker_id: string;
  step_instance_id: string;
  title: string;
  description?: string | null;
  status: string;
  resolution_notes?: string | null;
  created_by_user_id?: string | null;
  created_at?: string;
  resolved_at?: string | null;
  age_seconds?: number;
};

export type StepInstance = {
  step_instance_id: string;
  step_template_id: string;
  name: string;
  step_order: number;
  status: string;
  responsibility: string;
  owner_user_id?: string | null;
  opened_at?: string;
  closed_at?: string | null;
  blockers?: StepBlocker[];
};

export type PhaseInstance = {
  phase_instance_id: string;
  phase_template_id?: string | null;
  name: string;
  description?: string | null;
  phase_order: number;
  target_duration_days?: number | null;
  internal_notes?: string | null;
  is_client_specific: boolean;
  status: string;
  completed_at?: string | null;
  completed_by_user_id?: string | null;
  steps: StepInstance[];
};

export type OnboardingInstance = {
  instance_id: string;
  name?: string;
  instance_name?: string;
  client_name?: string;
  client_id: string;
  template_id: string;
  template_name?: string;
  status: string;
  start_date?: string;
  phases: PhaseInstance[];
};

export type OnboardingProgress = {
  total_tasks: number;
  completed_tasks: number;
  total_phases: number;
  completed_phases: number;
  task_completion_percent: number;
  is_complete: boolean;
};

export type OnboardingInstanceDetailResponse = {
  onboarding_instance: OnboardingInstance;
  progress: OnboardingProgress;
};

export type CreateOnboardingInstancePayload = {
  client_id: string;
  template_id?: string;
  template_name?: string;
  status?: string;
  responsibility?: string;
  admin_override?: boolean;
};

export type CreateClientPhasePayload = {
  name: string;
  description?: string;
  sequence_position?: number;
  target_duration_days?: number;
  internal_notes?: string;
};

export type UpdateClientPhasePayload = {
  name: string;
  description?: string;
  target_duration_days?: number;
  internal_notes?: string;
};

export type AssignStepOwnerPayload = {
  owner_user_id: string;
  reason?: string;
};

export type CreateStepBlockerPayload = {
  title: string;
  description?: string;
};

export type UpdateStepBlockerStatusPayload = {
  status: 'open' | 'in_progress' | 'resolved' | string;
  resolution_notes?: string;
  reason?: string;
};

export type CloseStepBlockerPayload = {
  resolution_notes: string;
  reason?: string;
};

export type CreateClientStepPayload = {
  name: string;
  step_order?: number;
  status?: string;
  responsibility?: string;
  owner_user_id?: string;
};

export type CompletePhasePayload = {
  reason?: string;
  override: boolean;
};

export type CompletePhaseResponse = {
  phase_instance: PhaseInstance;
  next_phase_activated: boolean;
  onboarding_completed: boolean;
  incomplete_tasks: { step_instance_id: string; name: string; status: string }[];
};

export type UpdateStepStatusPayload = {
  status: string;
  completion_method?: string;
};

export type UpdateStepStatusResponse = {
  step_instance: StepInstance;
  phase_auto_completed: boolean;
  phase_reopened: boolean;
  next_phase_activated: boolean;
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

export type ApiMethod = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

export type ApiErrorPayload = {
  error?: string;
  message?: string;
  active_work?: UserActiveWorkSummary;
  requires_confirmation?: boolean;
  matches?: unknown[];
  validation_errors?: TemplatePublishValidationIssue[];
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
  client_id?: string;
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
  client_id?: string;
  roles?: string[];
};

export type UpdateUserPayload = {
  name: string;
  email: string;
  password?: string;
  is_active?: boolean;
  client_id?: string;
  roles: string[];
  reason?: string;
};

export type UpdateUserRolesPayload = {
  roles: string[];
  reason?: string;
};

export type SetUserActivePayload = {
  is_active: boolean;
  reason?: string;
};

export type UserActiveWorkSummary = {
  active_task_count: number;
  pending_approval_count: number;
};

export type TransferUserWorkPayload = {
  to_user_id: string;
  reason?: string;
};

export type TransferUserWorkResult = {
  from_user_id: string;
  to_user_id: string;
  active_tasks_transferred: number;
  pending_approvals_transferred: number;
};

export type TemplateTask = {
  step_template_id: string;
  phase_step_id?: string;
  step_definition_id?: string;
  step_order: number;
  name: string;
  description?: string | null;
  is_mandatory: boolean;
  requires_approval: boolean;
  requires_attachment: boolean;
};

export type TemplatePublishValidationIssue = {
  code: string;
  field: string;
  message: string;
};

export type TemplatePhase = {
  phase_template_id: string;
  template_phase_id?: string;
  phase_definition_id?: string;
  phase_order: number;
  name: string;
  description?: string | null;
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
  name?: string;
  description?: string;
  is_mandatory?: boolean;
  requires_approval?: boolean;
  requires_attachment?: boolean;
  source_step_definition_id?: string;
};

export type CreateTemplatePhasePayload = {
  name?: string;
  description?: string;
  phase_order?: number;
  tasks: CreateTemplateTaskPayload[];
  source_phase_definition_id?: string;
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

export type StepAttachment = {
  attachment_id: string;
  step_instance_id: string;
  uploader_user_id?: string | null;
  file_name: string;
  content_type: string;
  file_size_bytes: number;
  created_at?: string;
};

export type StepApproval = {
  approval_id: string;
  status: string;
  submitted_at?: string | null;
  decided_at?: string | null;
  notes?: string | null;
  assigned_approver_user_id?: string | null;
  decided_by_user_id?: string | null;
  client_id?: string;
  client_name?: string;
  instance_id?: string;
  instance_name?: string;
  phase_instance_id?: string;
  phase_name?: string;
  step_instance_id: string;
  step_name?: string;
  step_order?: number;
  step_owner_user_id?: string | null;
};

export type StepInstance = {
  step_instance_id: string;
  step_template_id: string;
  name: string;
  description?: string | null;
  notes?: string | null;
  step_order: number;
  status: string;
  requires_approval?: boolean;
  requires_attachment?: boolean;
  responsibility: string;
  owner_user_id?: string | null;
  approver_user_id?: string | null;
  opened_at?: string;
  closed_at?: string | null;
  approval_status?: string | null;
  approval_submitted_at?: string | null;
  approval_assigned_approver_user_id?: string | null;
  approval_decided_at?: string | null;
  approval_decision_notes?: string | null;
  attachments?: StepAttachment[];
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
  description?: string;
  step_order?: number;
  status?: string;
  responsibility?: string;
  owner_user_id?: string;
  notes?: string;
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

export type UpdateStepNotesPayload = {
  notes?: string;
};

export type PhaseTemplate = {
  phase_template_id: string;
  template_phase_id?: string;
  phase_definition_id?: string;
  template_id: string;
  template_name: string;
  template_version?: number;
  phase_order: number;
  name: string;
  description?: string | null;
  step_count: number;
  usage_count?: number;
};

export type StepTemplate = {
  step_template_id: string;
  phase_step_id?: string;
  step_definition_id?: string;
  phase_template_id: string;
  template_phase_id?: string;
  phase_definition_id?: string;
  template_id: string;
  template_name: string;
  phase_name: string;
  step_order: number;
  name: string;
  description?: string | null;
  is_mandatory: boolean;
  requires_approval: boolean;
  requires_attachment: boolean;
  usage_count?: number;
};

export type CreateStepPayload = {
  name: string;
  description?: string;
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

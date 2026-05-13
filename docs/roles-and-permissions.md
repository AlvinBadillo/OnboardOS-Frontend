# Roles and Permissions Guide

This guide documents the four user types in OnboardOS, what each role can access, and how they participate in the onboarding workflow. It is intended for new developers, QA testers, operators, and anyone who needs to understand the system without reading the code first.

## Role Summary

OnboardOS has four primary user types:

| Role | Role value | Primary workspace | Scope |
| --- | --- | --- | --- |
| Medido Admin | `medido_admin` | `/admin` | Full internal operations access |
| Medido Onboarding Manager | `medido_onboarding_manager` | `/onboarding-manager` | Internal onboarding operations without Medido admin privileges |
| Client Admin | `client_admin` | `/account-manager` | Client-side administrator for one linked client |
| Client Member | `client_member` | `/viewers` | Client-side contributor for assigned onboarding tasks |

Accounts with client-side roles must be linked to a client record. A client admin or client member without a client link cannot use the normal client workspace.

## Workspace Routing

After login, users are routed by role in this priority order:

| Role present on user | Default workspace |
| --- | --- |
| `medido_admin` | `/admin` |
| `client_admin` | `/account-manager` |
| `medido_onboarding_manager` | `/onboarding-manager` |
| `client_member` | `/viewers` |

If a user has only a client link and no standard role, the fallback client workspace is `/client/[client_id]`.

## Route Access Rules

| Route area | Allowed roles |
| --- | --- |
| `/admin` | `medido_admin` |
| `/onboarding-manager` | `medido_admin`, `medido_onboarding_manager` |
| `/account-manager` | `medido_admin`, `client_admin` |
| `/viewers` | `medido_admin`, `client_member` |
| `/client/[client_id]` | `medido_admin` or any authenticated user linked to a client |
| `/access-denied` | Authenticated users redirected from blocked workspaces |

Unauthorized users are redirected or shown an access-denied panel. Anonymous users are prompted to log in.

## Medido Admin

Medido Admin is the highest-privilege role. It is intended for internal operators who manage all system data and system-wide configuration.

### Can Access

- Admin dashboard: `/admin`
- Admin users: `/admin/users`
- Admin clients: `/admin/clients`
- Admin templates: `/admin/templates`
- Admin reusable phases: `/admin/phases`
- Admin reusable steps: `/admin/steps`
- Admin profile: `/admin/profile`
- Client admin workspace for support/debugging: `/account-manager`
- Client member workspace for support/debugging: `/viewers`
- Direct client workspace routes: `/client/[client_id]`
- Onboarding manager workspace: `/onboarding-manager`

### Can Manage Users

Medido Admin can create all user types:

- Medido Admin
- Medido Onboarding Manager
- Client Admin
- Client Member

Medido Admin can edit user role assignments, activate and deactivate users, and update user details through the admin user directory and user detail pages.

Client Admin and Client Member users must be linked to a client. Medido Admin can create those users only when a client is selected.

When deactivating a user with active assigned work, the system requires ownership transfer before the deactivation can complete.

### Can Manage Clients

Medido Admin can:

- Create clients
- Edit client details and status
- Search and view all clients
- Open client detail pages
- Start onboarding for a client from a published template
- View current and historical onboarding instances for clients

### Can Manage Templates, Phases, and Steps

Medido Admin can:

- Create onboarding templates
- Publish templates
- Edit template metadata
- Create reusable phase templates
- Create reusable step templates
- Reuse phases and steps in templates
- Reorder phases and steps where allowed
- Delete editable draft steps/phases where allowed

Template tasks can be configured as:

- Mandatory
- Requires approval
- Requires attachment

### Can Manage Onboarding Instances

Medido Admin can:

- Start onboarding instances for clients
- View full onboarding pipeline details
- Add client-specific phases and steps
- Assign task owners
- Update task status
- Manage blockers
- Upload and remove attachments
- Override phase completion where the admin UI supports it

## Medido Onboarding Manager

Medido Onboarding Manager is an internal operations role focused on onboarding execution. It can manage clients, templates, phases, steps, users, onboarding instances, assignments, blockers, attachments, and approvals, but it cannot create or edit Medido Admin users.

### Can Access

- Onboarding manager dashboard and approval inbox: `/onboarding-manager`
- Client onboarding status directory: `/onboarding-manager/clients`
- Client onboarding detail pages: `/onboarding-manager/clients/[client_id]`
- Template workspace: `/onboarding-manager/templates`
- Reusable phase workspace: `/onboarding-manager/phases`
- Reusable step workspace: `/onboarding-manager/steps`
- User workspace: `/onboarding-manager/users`
- Profile: `/onboarding-manager/profile`

### Cannot Access

- Admin-only workspace routes under `/admin`
- Client admin workspace as a client-side user
- Client member workspace as a client-side user

### Can Manage Users

Onboarding Managers can create and edit these user types:

- Medido Onboarding Manager
- Client Admin
- Client Member

They cannot create or edit Medido Admin users.

They can view user detail pages and open the edit flow for allowed target user types. For client-linked users, they must maintain the client association rules used by the system.

### Can Manage Clients

Onboarding Managers can:

- View client records
- View all client onboarding statuses
- Search client records and onboarding statuses
- Open client detail pages in the onboarding manager workspace
- See all clients available to onboarding operations

### Can Manage Templates, Phases, and Steps

Onboarding Managers can:

- Create onboarding templates
- Publish templates
- Create reusable phases
- Create reusable steps
- Reuse existing phase and step catalog items
- Configure mandatory, approval-required, and attachment-required steps

This is the primary role for building the onboarding template that later becomes a client onboarding instance.

### Can Start and Run Onboarding

Onboarding Managers can:

- Start an onboarding instance for a client using a published template
- View the full onboarding instance flow
- Select phases and steps in the manager workspace
- Update step status where the workflow allows it
- Assign or change step owners
- Manage blockers
- Upload attachments on required-attachment tasks
- Save notes
- Complete phases or override phase completion where available

### Can Approve or Reject Submitted Work

The onboarding manager dashboard includes a pending approvals inbox. It shows submitted steps that require approval.

For approval-required steps, the Onboarding Manager can:

- View the submitted approval item
- Open the underlying client step
- Approve the step
- Reject the step with a required reason

When a step is rejected, it returns to an editable workflow state so the client-side user can resubmit it. When approved, the step is completed and can contribute to phase and onboarding completion.

## Client Admin

Client Admin is the client-side administrator for a single linked client. This role manages the client team and coordinates client-side execution of onboarding tasks.

### Can Access

- Client admin workspace: `/account-manager`
- Client admin profile: `/account-manager/profile`
- Client-linked onboarding workspace for their client

### Cannot Access

- Admin routes under `/admin`
- Onboarding manager routes under `/onboarding-manager`
- Other clients' workspaces
- Client member workspace as a normal member unless explicitly routed by role/session

### Client Scope

Client Admin access is scoped to the client attached to the user account. The workspace resolves the client from the authenticated user. If the account has no client link, the workspace shows that no client workspace is available.

### Can Manage Client Members

Client Admin can:

- View users linked to the same client
- Create Client Member users for the same client
- See active client members available for task ownership

Client Admin cannot create Medido Admin or Medido Onboarding Manager users from the client admin workspace.

### Can Assign Task Owners

Client Admin can assign onboarding tasks to active Client Members from the same client.

Task assignment behavior:

- The assignee must be an active Client Member linked to the same client.
- The assignment can include an optional reason.
- Assignments are made from the step workspace owner editor.

### Can Work on Client Onboarding

Client Admin can:

- View the full client onboarding instance flow
- View phases and steps for the client
- Select a phase and step
- Update step status where allowed
- Manage blockers for steps
- Upload attachments for required-attachment steps
- Save task notes where allowed by the backend

### Can Manage Blockers

Client Admin can perform blocker operations from the step workspace:

- Create blockers
- View active blockers
- View closed blockers
- View all blockers
- Update blocker status
- Close blockers with resolution notes

This is the normal client-side role for reporting and resolving blockers when the client team is coordinating work.

## Client Member

Client Member is the client-side contributor role. It is meant for users who complete assigned onboarding work.

### Can Access

- Client member workspace: `/viewers`
- Client member profile: `/viewers/profile`
- Client-linked onboarding workspace for their client

### Cannot Access

- Admin routes under `/admin`
- Onboarding manager routes under `/onboarding-manager`
- Client admin routes under `/account-manager`
- Other clients' workspaces

### Client Scope

Client Member access is scoped to the client attached to the user account. If the account has no client link, the workspace shows that no client workspace is linked to the account.

### Can View Onboarding Work

Client Members can:

- View the onboarding instance flow for their client
- View phases and steps
- Select a phase and step
- See step status, ownership, responsibility, notes, blockers, and attachments

### Can Update Assigned Work

Client Members can update task status only when the workflow and ownership allow it.

Typical allowed status changes include:

- `not_started`
- `in_progress`
- `submitted` for approval-required tasks
- `completed` for tasks that do not require approval

Important rules:

- A Client Member cannot complete a blocked task directly.
- If a task requires an attachment, the member must upload a valid attachment before completing or submitting the task.
- If a task requires approval, the member submits the task instead of completing it directly.
- If the task is rejected, the member can redo/resubmit it.

### Can Upload Attachments

For steps marked as requiring attachments, Client Members can upload supported files before completion or submission.

Supported attachment types in the UI:

- PDF
- PNG
- JPEG
- Text
- CSV
- JSON
- ZIP

The UI communicates when a required attachment is missing.

### Blocker Permissions

Client Members can view blockers on tasks, but blocker creation and resolution are handled by higher-privilege client or internal roles. In practice, Client Admins or Onboarding Managers create and resolve blockers when the client-side workflow is blocked.

## Onboarding Workflow by Role

This is the typical complete workflow:

1. Medido Admin creates the client record.
2. Medido Admin creates or manages user accounts:
   - Onboarding Manager
   - Client Admin
   - Client Members
3. Onboarding Manager creates the onboarding template.
4. Onboarding Manager configures phases and steps.
5. Onboarding Manager publishes the template.
6. Onboarding Manager starts an onboarding instance for the client.
7. Client Admin opens the client workspace and assigns tasks to Client Members.
8. Client Members complete assigned tasks.
9. If a blocker occurs, Client Admin or Onboarding Manager records it, tracks it, and resolves it.
10. If a task requires approval, Client Member submits it.
11. Onboarding Manager approves or rejects the submitted task.
12. If rejected, Client Member redoes/resubmits the task.
13. If approved, the task completes.
14. When every required step and phase is completed, the onboarding instance completes.

## Step Statuses

The common step statuses used across the workflow are:

| Status | Meaning |
| --- | --- |
| `not_started` | Work has not begun |
| `in_progress` | Work is actively being handled |
| `submitted` | Client-side work was submitted for approval |
| `completed` | Work is complete |
| `blocked` | Work is blocked by an active blocker |
| `skipped` | Work was intentionally skipped where the workflow allows |

Blocked steps cannot be completed directly. The blocker must be resolved first.

## Approval Flow

Approval-required steps are configured at the template task level.

The approval flow is:

1. Client Member or eligible client-side user works the task.
2. The user changes the step status to `submitted`.
3. The step appears in the Onboarding Manager pending approvals inbox.
4. Onboarding Manager chooses:
   - Approve: step becomes completed.
   - Reject: a rejection reason is required, and the step returns to a state where the client can redo and resubmit.
5. After resubmission, the Onboarding Manager reviews again.

Client-side users cannot directly complete approval-required tasks.

## Attachment Flow

Attachment-required steps are configured at the template task level.

The attachment flow is:

1. User opens the step workspace.
2. UI shows the attachment requirement and upload control.
3. User uploads a supported file.
4. The task can then be completed or submitted, depending on whether it also requires approval.

If no attachment exists, the UI blocks completion/submission and shows an attachment-required message.

## Blocker Flow

Blockers represent work that cannot proceed because of missing information, external dependency, technical issue, or other delay.

The blocker flow is:

1. A Client Admin, Onboarding Manager, or Admin opens the step blocker panel.
2. The user creates a blocker with a title and optional description.
3. The step becomes blocked or is shown with active blocker context.
4. Users can view Active, Closed, and All blockers.
5. A blocker can be updated to `open`, `in_progress`, or `resolved`.
6. Closing a blocker requires resolution notes.
7. Once blockers are resolved, eligible users can continue the step workflow.

## User Management Rules

| Creator role | Can create Medido Admin | Can create Onboarding Manager | Can create Client Admin | Can create Client Member |
| --- | --- | --- | --- | --- |
| Medido Admin | Yes | Yes | Yes | Yes |
| Onboarding Manager | No | Yes | Yes | Yes |
| Client Admin | No | No | No | Yes, for their client |
| Client Member | No | No | No | No |

Client-linked user types:

- Client Admin
- Client Member

These users must be associated with a client.

## Practical Permission Matrix

| Capability | Medido Admin | Onboarding Manager | Client Admin | Client Member |
| --- | --- | --- | --- | --- |
| Access `/admin` | Yes | No | No | No |
| Access `/onboarding-manager` | Yes | Yes | No | No |
| Access `/account-manager` | Yes | No | Yes | No |
| Access `/viewers` | Yes | No | No | Yes |
| Create clients | Yes | Yes, in onboarding manager client workflows where available | No | No |
| View all clients | Yes | Yes | No, only own client | No, only own client |
| Create Medido Admin users | Yes | No | No | No |
| Create Onboarding Managers | Yes | Yes | No | No |
| Create Client Admins | Yes | Yes | No | No |
| Create Client Members | Yes | Yes | Yes, own client only | No |
| Create templates | Yes | Yes | No | No |
| Publish templates | Yes | Yes | No | No |
| Start onboarding instances | Yes | Yes | No | No |
| Assign task owners | Yes | Yes | Yes, to same-client members | No |
| Update assigned task status | Yes | Yes | Yes | Yes, for allowed assigned work |
| Upload required attachments | Yes | Yes | Yes | Yes, where task is accessible |
| Create and resolve blockers | Yes | Yes | Yes | View-only/limited |
| Approve or reject submitted steps | Yes through manager/admin operations where available | Yes | No | No |
| Complete onboarding | Yes | Yes | Indirectly through completing client tasks | Indirectly through assigned tasks |

## Notes for Developers and QA

- Route access is enforced in `ProtectedGate` using role lists and client-link checks.
- Default post-login workspace selection is defined in `workspaceForUser`.
- Client Admin and Client Member views share the `ClientDashboard` component, but permissions differ based on role and props.
- Onboarding Manager and Client Dashboard use the same modern phase/step workspace pattern.
- The highest-signal e2e coverage for a complete real workflow is `tests/e2e/full-onboarding.spec.ts`.
- The full e2e suite should currently report 43 tests.


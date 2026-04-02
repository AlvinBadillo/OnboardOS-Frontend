# Playwright User Flows

## Test Environment

- Run browser tests against the Next.js frontend at `PLAYWRIGHT_BASE_URL` or `http://localhost:3000` by default.
- The frontend must talk to the backend through the Next.js proxy route `/api/backend/*`.
- Browser-side tests should not call the backend directly. UI requests should always flow through the proxy so they exercise the same headers and error handling as production UI code.
- Protected requests depend on the dev-only `X-User-Id` header. The frontend stores it in `localStorage` under `dev_user_id_header`.
- Playwright auth setup should populate `localStorage.dev_user_id_header` before loading protected pages.
- Use env-supplied user IDs for role fixtures:
  - `PW_ADMIN_USER_ID`
  - `PW_ACCOUNT_MANAGER_USER_ID`
  - `PW_ONBOARDING_MANAGER_USER_ID`
  - `PW_VIEWER_USER_ID`
- Test teardown also requires `PLAYWRIGHT_DATABASE_URL`, pointed at the same PostgreSQL database the backend is using for the test run.
- The shared `api` fixture assigns a unique prefix per test and uses that prefix for disposable records created through UI forms and API helpers.
- If the frontend dev server is already running, `PLAYWRIGHT_SKIP_WEBSERVER=1` tells Playwright to reuse it instead of starting `npm run dev`.

## Implemented Flow Catalog

### App Shell And Access

- Root route redirects from `/` to `/admin`.
- Missing `dev_user_id_header` blocks protected admin pages before backend calls.
- The admin shell should render top navigation and the working user input once a user ID is present.
- Backend authorization failures should surface through the existing toast/error patterns.

### Admin Dashboard

- Load `/admin` successfully for an authorized user.
- Verify dashboard cards load clients, templates, phase templates, and step templates.
- Open recent client details from the dashboard.
- Open recent template details from the dashboard.

### Users

- Load `/admin/users`.
- Search users by name/email.
- Paginate the list.
- Create a user with one or more roles.
- Show duplicate-email conflict feedback.
- Show validation feedback for invalid email or invalid role input.

### Clients

- Load `/admin/clients`.
- Search and paginate the client list.
- Create a client successfully.
- Trigger duplicate-detection confirmation, then confirm and create anyway.
- Start onboarding directly from the client list using a published template selection.
- Open client detail from the list.

### Templates

- Load `/admin/templates`.
- Search and paginate templates.
- Create a draft template from `/admin/templates/new`.
- Create a published template from `/admin/templates/new`.
- Publish a draft template from the templates list.
- Publish a draft template from the template detail page.

### Template Detail

- Load `/admin/templates/[template_id]`.
- Open the template metadata edit modal from the compact `Edit` action.
- Update draft template metadata and surface validation errors in the modal flow.
- Update published template metadata and verify clone-to-draft behavior.
- Add a phase with initial tasks.
- Reuse a phase from the phase catalog.
- Reorder phases and persist the updated order.

### Phase Detail

- Load `/admin/phases/[phase_template_id]`.
- Update phase metadata.
- Delete a phase.
- Add a step.
- Reuse a step from the step catalog.
- Reorder steps and persist the updated order.

### Step Catalog

- Load `/admin/steps`.
- Search the step catalog.
- Edit a step template.
- Delete a step template.
- Jump from the step catalog to the parent phase detail page.

### Client Onboarding Workspace

- Load `/admin/clients/[client_id]`.
- Start onboarding from a published template.
- Load an existing onboarding instance by ID.
- Create a client-specific phase with its initial client-specific step.
- Create a client-specific step under a client-specific phase.
- Update task status from the pipeline workspace and surface auto-complete / reopen events.
- Assign a step owner.
- Update a client-specific phase.
- Delete a client-specific phase.
- Complete a phase through the completion controls.
- Override-complete a phase with incomplete tasks as an admin.
- Move a client-specific phase up/down using the current recreate-and-delete workaround and verify order persistence.

## Constraint And Error Matrix

### Auth And RBAC

- `401`: missing `X-User-Id`
- `403`: user lacks required role for the route/action
- Roles allowed for client and onboarding instance management: `admin`, `account_manager`, `onboarding_manager`
- Roles allowed for template, phase-template, and step-template management: `admin`, `onboarding_manager`

### Validation And Conflict Rules

- Client creation requires valid business and contact emails plus a valid phone number.
- Duplicate client detection returns `409` with `requires_confirmation=true` until the UI resubmits with `confirm_duplicate=true`.
- User creation rejects duplicate emails and invalid/unknown roles.
- Onboarding instance creation requires:
  - a published template
  - a client still in `draft`
  - no existing active onboarding unless `admin_override=true` and the actor is an admin
- Phase reorder and step reorder payloads must include every ID exactly once.
- Ad-hoc client steps are allowed only on client-specific phases.
- Completed client-specific phases cannot be updated or deleted.
- Step owner assignment requires an active assignable user with an allowed role.

### Published Template Mutation Rule

- Editing or reordering a published template does not mutate the published record in place.
- The backend clones the published template into a new draft version, then applies the mutation there.
- Tests must verify the resulting draft-version behavior instead of assuming that the original published template was edited directly.

## Current Suite Inventory

- `tests/e2e/smoke.spec.ts`: 3 tests
- `tests/e2e/users.spec.ts`: 2 tests
- `tests/e2e/clients.spec.ts`: 3 tests
- `tests/e2e/templates.spec.ts`: 5 tests
- `tests/e2e/onboarding.spec.ts`: 3 tests
- Current total: `16` Playwright tests

## Current Automated Coverage

### Smoke And Platform

- Protected gate when no stored user ID exists
- Admin shell boot with a valid admin user ID
- Root redirect to `/admin`
- Viewer-session `403` surfacing through the existing toast path

### Implemented Admin Flows

- Users: create, search, duplicate conflict, invalid role validation
- Clients: create, duplicate warning flow, confirmed conflict behavior, search, detail open, dashboard navigation to detail, list-based onboarding quick action
- Templates: create draft, create published, publish from list/detail
- Template detail: open metadata modal, save metadata, validate invalid metadata, verify published-template clone behavior, add phase, reuse phase, reorder phases
- Phase/step management: update phase, add/reuse/reorder step, edit step from catalog, jump to phase
- Client onboarding workspace: start onboarding, conflict without override, admin override, load pipeline, create/edit/delete client-specific phases, create client-specific steps, assign owner, update step status, auto-complete/reopen phases, override phase completion

### RBAC And Negative Cases

- Viewer receives forbidden behavior on an admin-only page
- Missing user ID produces the local protected-gate block
- Invalid role input surfaces validation feedback during user creation

## Documented But Not Yet Automated

- Dashboard data-card content verification for clients, templates, phases, and steps
- Users pagination behavior
- Clients pagination behavior
- Template publish from the template detail page
- Phase delete flow
- Step template delete flow
- Client-specific phase move/reorder persistence
- Standard non-override phase completion via the `Complete Phase` button
- Invalid phase reorder and step reorder payload handling
- Completed client-specific phase immutability
- Invalid owner assignment
- Backend `401` verification on forced requests without `X-User-Id`

## Current Test Breakdown

This section maps the current Playwright files to the exact behaviors each test covers today.

### `tests/e2e/smoke.spec.ts`

#### `blocks protected routes when no dev user header is stored`

- Opens `/admin` with no preloaded `localStorage.dev_user_id_header`
- Verifies the frontend `ProtectedGate` blocks the workspace before protected data loads
- Confirms the inline guidance for setting the dev user header is visible

#### `redirects root to /admin and loads admin navigation for an admin user`

- Seeds an admin user ID into local storage through the shared auth fixture
- Opens `/`
- Verifies the root redirect lands on `/admin`
- Confirms the admin shell renders navigation plus the working user header input

#### `surfaces forbidden backend responses for a viewer session`

- Seeds the viewer user ID
- Opens `/admin/users`
- Verifies the page shell loads but the backend response is surfaced as an authorization error toast
- Confirms the viewer role is not treated as an admin-capable actor

### `tests/e2e/users.spec.ts`

#### `creates a user, supports search, and shows duplicate conflict feedback`

- Opens `/admin/users` as an admin
- Creates a unique user with `viewer,onboarding_manager` roles
- Verifies the success toast
- Searches the directory by the created email and confirms the new row is present
- Re-submits the same email and verifies duplicate-user conflict handling

#### `shows validation feedback for invalid role input`

- Opens `/admin/users` as an admin
- Submits a valid name and email but includes an unknown role
- Verifies the backend validation error is surfaced through the UI toast

### `tests/e2e/clients.spec.ts`

#### `creates a client, shows duplicate warning, and opens details`

- Opens `/admin/clients` as an admin
- Verifies the create-client modal body can scroll and reaches lower fields like notes
- Creates a unique client and verifies success feedback
- Searches for that client and opens the detail page
- Confirms the detail page shows the created client data
- Re-submits another client with the same name but a different email to trigger backend duplicate detection
- Verifies the duplicate-warning flow appears
- Clicks `Create anyway`
- Verifies the current backend behavior after confirmation
  - today this results in a conflict toast instead of a successful create for exact warning cases that still violate DB uniqueness constraints

#### `loads a seeded client detail from dashboard navigation`

- Creates a disposable client through the backend API helper
- Opens `/admin`
- Navigates from dashboard to client list to detail
- Verifies the route and client heading match the seeded record

#### `starts onboarding from the client list quick action and auto-loads the pipeline in client detail`

- Creates a published template and a draft client through backend setup helpers
- Opens `/admin/clients`
- Selects the published template in the shared quick-action control
- Starts onboarding directly from the client row
- Verifies the success toast
- Opens the client detail page from that same row
- Verifies the client detail page auto-loads the onboarding pipeline

### `tests/e2e/templates.spec.ts`

#### `creates and publishes a template from the templates workspace`

- Opens `/admin/templates/new` as an admin
- Creates a draft template with one phase and one task
- Verifies success feedback
- Opens `/admin/templates`
- Searches for that template
- Publishes it from the list page
- Verifies the template is now shown as published

#### `edits published template metadata by cloning into a new draft version`

- Uses backend API setup to create a published template
- Opens the template detail page
- Launches the compact metadata edit modal from the `Edit` action
- Saves updated name and category values
- Verifies the success toast, updated heading text, updated category text, and version bump
- Verifies the page route changes away from the original published template ID

#### `shows a clear validation error when template metadata is invalid`

- Uses backend API setup to create a draft template
- Opens the template detail page
- Launches the metadata edit modal
- Clears the template name and submits the modal form
- Verifies the validation toast includes the backend error text
- Confirms the original template heading remains visible after the failed update

#### `adds a phase, reuses a phase, creates a step, and reorders phases from template detail`

- Uses backend API setup to create:
  - a source template with a reusable phase
  - a target template to edit
- Opens the target template detail page
- Adds a new phase through the `Add Phase` form
- Reuses the source phase through the `Reuse Phase` form
- Opens the added phase preview and creates a new reusable step from template detail
- Reorders phases using drag and drop, then saves the order
- Verifies the reorder success feedback

#### `updates, reuses, reorders, and navigates steps from phase and step catalog pages`

- Uses backend API setup to create:
  - a template with a phase and multiple steps
  - a source template with a reusable step
- Opens the phase detail page
- Updates phase metadata
- Adds a new step
- Reuses a step from the source template
- Reorders steps and saves the new order
- Opens the step catalog
- Searches for a unique step created by this test
- Edits that step from the catalog
- Uses `Jump to Phase` and verifies it returns to the correct phase detail page

### `tests/e2e/onboarding.spec.ts`

#### `starts onboarding, loads pipeline by id, creates client phases/steps, assigns owner, and updates/deletes the client phase`

- Uses backend API setup to create:
  - a published onboarding template
  - a draft client
- Opens the client detail workspace
- Starts onboarding from the published template
- Verifies the onboarding pipeline panel appears
- Loads the same pipeline again by instance ID
- Creates a client-specific phase with its first step
- Adds another client-specific step inside that new phase
- Assigns a step owner using the admin user ID
- Edits the client-specific phase through the current prompt-driven UI
- Deletes the client-specific phase
- Verifies each mutation shows success feedback

#### `shows active onboarding conflict and allows admin override retry`

- Uses backend API setup to create:
  - two published templates
  - one draft client
  - one already-active onboarding instance for that client
- Opens the client detail workspace
- Attempts to start onboarding again with a different template
- Verifies the backend active-onboarding conflict is surfaced
- Enables admin override
- Retries the action
- Verifies onboarding starts successfully after override

#### `updates task statuses, reopens phases on revert, and supports override phase completion`

- Uses backend API setup to create:
  - a published two-phase onboarding template
  - a draft client
- Starts onboarding from the client detail page
- Completes the first task from the pipeline workspace
- Verifies the success toast includes phase auto-completion and next-phase activation signals
- Verifies the first phase becomes `completed`
- Verifies the second phase becomes `in_progress`
- Reverts the first task back to `in_progress`
- Verifies the success toast includes phase reopen behavior
- Completes the first task again to restore the pipeline state
- Uses `Override Complete` on the second phase and accepts the required prompt reason
- Verifies the success toast reports phase completion, onboarding completion, and incomplete-task override metadata
- Verifies the second phase becomes `completed`

## Debugging The Suite

### Recommended Modes

- Run the full suite serially for stability:
  - `npx playwright test --project=chromium --workers=1`
- Run a single file:
  - `npx playwright test tests/e2e/templates.spec.ts --project=chromium --workers=1`
- Run a single test by name:
  - `npx playwright test -g "starts onboarding, loads pipeline by id" --project=chromium --workers=1`

### Step-Through Debugging

- Open the Playwright inspector and pause automatically:
  - `npx playwright test --debug`
- Debug a single file:
  - `npx playwright test tests/e2e/onboarding.spec.ts --project=chromium --workers=1 --debug`
- Debug a single named test:
  - `npx playwright test -g "redirects root to /admin" --project=chromium --workers=1 --debug`

### Visual Debugging

- Run headed:
  - `npm run test:e2e:headed`
- Open Playwright UI mode:
  - `npm run test:e2e:ui`
- Reuse an already-running frontend server:
  - `PLAYWRIGHT_SKIP_WEBSERVER=1 npx playwright test --project=chromium --workers=1`
- UI mode is useful when you want to re-run one test repeatedly, inspect traces, and watch locator resolution interactively.

### Traces And Videos

- After a failure, open the saved trace:
  - `npx playwright show-trace test-results/<path-to-trace>.zip`
- The suite is configured to retain:
  - traces on failure
  - screenshots on failure
  - videos on failure

### Useful Practices

- Keep `--workers=1` while debugging because these tests create and mutate backend data.
- Start with `smoke.spec.ts` if you are unsure whether env or auth setup is correct.
- If a test relies on backend-generated data, prefer rerunning just that file or just that test name instead of the whole suite.
- If you are inspecting selector behavior, run with `--debug` so Playwright shows the inspector and current locator matches.

## Test Data Rules

- Prefer backend API setup helpers instead of UI setup for preconditions.
- Create unique disposable clients/templates per test or describe block.
- Use response IDs as the source of truth for follow-up setup and assertions.
- Do not rely on name-based lookups except in tests that intentionally validate the frontend fallback path.
- Keep destructive tests scoped to disposable local data only.

## Automatic Cleanup

- Every test gets its own generated prefix through the shared Playwright fixture in `tests/fixtures/test.ts`.
- Helpers such as `api.uniqueName(...)` use that prefix so created users, clients, templates, and related records can be traced back to one specific test.
- In `finally`, the fixture runs the DB cleanup helper in `tests/fixtures/cleanup.ts`, even when the test fails.
- Cleanup currently removes, in dependency-safe order:
  - `onboarding_template_assignment_audit`
  - `onboarding_instance`
  - `onboarding_template` and its cascaded phase/step templates
  - `client`
  - `app_user` and cascaded `user_role` rows
- Child records created under disposable clients or templates do not need their own namespaced labels because they are removed by foreign-key cascades when the parent record is deleted.
- If cleanup fails, the test should be treated as incomplete because leftover state can contaminate later runs.
- Required env:
  - `PLAYWRIGHT_DATABASE_URL=postgres://...`
- Recommended workflow:
  - point Playwright at a disposable local development database
  - keep `--workers=1` while the suite is still evolving
  - prefer `api.uniqueName(...)` for any top-level record that is expected to survive long enough to require teardown

## Future Backlog From Proposal

These flows belong in documentation and backlog tracking, not in the required pass/fail Playwright suite yet.

- Role-based routing beyond the current admin workspace
- Control Tower dashboard with real progress and blocker metrics
- Task status transitions and lifecycle updates
- Readiness gates and dependency enforcement
- Blocker CRUD and blocker visibility
- Approval flows
- Attachment flows
- Notification and escalation flows
- Dashboard refresh/performance targets under load

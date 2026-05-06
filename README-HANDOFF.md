# Admin UI Handoff README

This document is the project handoff for the current Next.js Admin UI implementation.
It explains what was built, how data flows, which APIs are wired, and what to do next.

## 1) Current Scope

Implemented frontend scope:
- Dashboard
- Clients
- Client-facing onboarding dashboard
- Onboarding Templates
- Phase Template Catalog
- Step Template Catalog
- Onboarding instance workspace
- Step owner assignment and status updates
- Step blockers

Current auth/session scope:
- `/login` is the frontend entry route.
- Protected requests use the backend-authenticated session cookie in production.
- Dev-only `X-User-Id` fallback exists only when `NEXT_PUBLIC_DEV_AUTH_ENABLED=true`.
- Each workspace has a profile page with logout confirmation.

Recent merge result:
- Admin client detail keeps `Edit Client` and adds a `Client View` route action.
- Client routes from the client-view branch are now active under `/client`.
- Blocker models, forms, filters, close/update actions, and E2E coverage are included.
- Shared modal behavior combines mounted portal safety with scroll containment for long forms.
- Playwright is configured for serial execution because the suite mutates a shared backend database.

## 2) Runtime Architecture

Request path:
1. UI page/component calls `apiRequest(...)` from `lib/api.ts`
2. `apiRequest` sends request to same-origin `/api/backend/*`
3. Next route handler `app/api/backend/[...path]/route.ts` proxies to backend base URL
4. Proxy forwards cookies, optional bearer auth, and dev header only when explicitly enabled
5. Backend verifies identity and applies role checks

Why this design:
- Avoids browser CORS issues
- Centralizes headers and error shaping
- Keeps UI code simple and consistent

## 3) Project Structure (Important Files)

- `app/admin/*`: Admin pages
- `app/client/*`: Client-safe onboarding workspace pages
- `app/login/page.tsx`: login flow and session restoration entry
- `app/access-denied/page.tsx`: forbidden-route fallback
- `app/admin/layout.tsx`: Admin layout shell
- `components/admin/*`: nav, shell, profile view, protected gate
- `components/providers/dev-user-context.tsx`: auth/session state and dev override handling
- `components/providers/toast-context.tsx`: global toasts
- `components/ui/*`: pagination, loading/empty state, copy ID button
- `lib/api.ts`: centralized request helper + error mapping
- `lib/workspace-access.ts`: role-to-workspace mapping and access helpers
- `types/index.ts`: shared TS models/payloads
- `docs/admin-ui.md`: compact usage guide
- `docs/playwright-user-flows.md`: exact E2E flow inventory
- `docs/repo-map.md`: repository inventory and ownership map

## 4) Route Inventory

- `/login` Login screen
- `/access-denied` Forbidden route fallback
- `/admin` Dashboard
- `/admin/profile` Admin profile + logout
- `/admin/clients` Client list/create
- `/admin/clients/[client_id]` Client detail, edit modal, onboarding workspace, blockers, client-view handoff
- `/admin/templates` Template list
- `/admin/templates/new` Template create
- `/admin/templates/[template_id]` Template detail + phase operations + phase reorder
- `/admin/phases` Phase template catalog
- `/admin/phases/[phase_template_id]` Phase detail/patch/delete + step add/reuse/reorder
- `/admin/steps` Step template catalog + patch/delete
- `/account-manager` Placeholder role workspace
- `/account-manager/profile` Client Admin profile + logout
- `/onboarding-manager` Medido Onboarding Manager workspace
- `/onboarding-manager/profile` Medido Onboarding Manager profile + logout
- `/viewers` Client Member workspace
- `/viewers/profile` Client Member profile + logout
- `/client` Client dashboard resolver from working user to client ID
- `/client/[client_id]` Client-safe onboarding dashboard

## 5) API Coverage Matrix

Clients:
- `GET /clients` wired (search + pagination)
- `GET /clients/:client_id` wired
- `POST /clients` wired (includes duplicate-confirmation 409 flow)
- `PATCH /clients/:client_id` wired

Onboarding instances:
- `POST /onboarding-instances` wired
- `GET /onboarding-instances` wired
- `GET /onboarding-instances/:instance_id` wired
- `DELETE /onboarding-instances/:instance_id` wired
- `POST /onboarding-instances/:instance_id/phases` wired

Phase instances and live steps:
- `PATCH /phase-instances/:phase_instance_id/client` wired
- `DELETE /phase-instances/:phase_instance_id/client` wired
- `PATCH /phase-instances/:phase_instance_id/complete` wired
- `POST /phase-instances/:phase_instance_id/steps` wired
- `PATCH /step-instances/:step_instance_id/owner` wired
- `PATCH /step-instances/:step_instance_id/status` wired
- `POST /step-instances/:step_instance_id/blockers` wired
- `PATCH /step-blockers/:blocker_id/status` wired
- `POST /step-blockers/:blocker_id/close` wired

Onboarding templates:
- `GET /onboarding-templates` wired (search + pagination)
- `GET /onboarding-templates/:template_id` wired
- `POST /onboarding-templates` wired
- `POST /onboarding-templates/:template_id/phases` wired
- `POST /onboarding-templates/:template_id/phases/reuse` wired
- `POST /onboarding-templates/:template_id/phases/reorder` wired

Phase templates:
- `GET /phase-templates` wired
- `PATCH /phase-templates/:phase_template_id` wired
- `DELETE /phase-templates/:phase_template_id` wired

Step templates:
- `GET /step-templates` wired
- `POST /phase-templates/:phase_template_id/steps` wired
- `POST /phase-templates/:phase_template_id/steps/reuse` wired
- `POST /phase-templates/:phase_template_id/steps/reorder` wired
- `PATCH /step-templates/:step_template_id` wired
- `DELETE /step-templates/:step_template_id` wired

## 6) Data Contracts Used by UI

Canonical TS models are in `types/index.ts`:
- `Client`
- `OnboardingTemplate`
- `TemplatePhase`
- `TemplateTask`
- `PhaseTemplate`
- `StepTemplate`
- `CreateClientPayload`
- `CreateOnboardingTemplatePayload`
- `CreateTemplatePhasePayload`
- `CreateTemplateTaskPayload`
- `CreateStepPayload`
- `ReorderPhasesPayload`
- `ReorderStepsPayload`
- `StepBlocker`
- `CreateStepBlockerPayload`
- `UpdateStepBlockerStatusPayload`
- `CloseStepBlockerPayload`
- `CreateClientPhasePayload`
- `UpdateClientPhasePayload`
- `CreateClientStepPayload`
- `AssignStepOwnerPayload`
- `UpdateStepStatusPayload`

Error model:
- `ApiError` + `ApiErrorPayload`
- status-aware message normalization in `normalizeErrorMessage(...)`

## 7) Auth And Session Behavior

- Browser login posts email/password to `/api/backend/auth/login`.
- Backend sets an HttpOnly session cookie and the frontend restores identity with `/api/backend/auth/me`.
- `ProtectedGate` blocks unauthenticated users and redirects forbidden role access to `/access-denied`.
- Workspace selection is role-based:
  - `medido_admin` -> `/admin`
  - `client_admin` -> `/account-manager`
  - `medido_onboarding_manager` -> `/onboarding-manager`
  - `client_member` -> `/viewers`
- Profile pages own the logout action and require confirmation before redirecting to `/login`.
- In dev-only mode, the localStorage key `dev_user_id_header` can still override identity, but only when `NEXT_PUBLIC_DEV_AUTH_ENABLED=true`.

## 8) Error UX Mapping

Mapped in `lib/api.ts` and surfaced in toast notifications:
- `400` Validation failed
- `401` Sign-in required or expired session
- `403` Insufficient permissions
- `404` Not found
- `409` Conflict (includes duplicate/ordering details when provided)

## 9) Search + Pagination Behavior

Implemented where backend supports it:
- `/clients?search=&limit=&offset=`
- `/onboarding-templates?search=&limit=&offset=`

Current pagination strategy:
- Cursorless offset pagination
- Page size currently `10`
- Next page enabled when returned row count equals page size

## 10) Ordering UX

Phases:
- Template detail page supports drag-and-drop reordering plus up/down fallback controls
- Save calls `POST /onboarding-templates/:template_id/phases/reorder`
- Sends full `phase_template_ids` array
- Template detail also supports creating a new reusable step directly into any phase from the page-level modal or phase preview modal

Steps:
- Phase detail page supports up/down reordering
- Save calls `POST /phase-templates/:phase_template_id/steps/reorder`
- Sends full `step_template_ids` array

## 11) Setup and Run

Environment:
```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
NEXT_PUBLIC_DEV_AUTH_ENABLED=false
```

Run:
```bash
npm install
npm run dev
```

Open:
```text
http://localhost:3000/login
```

## 12) Known Environment Issue (Important)

In this workspace, old Next build folders are root-owned and can block builds:
- `.next`
- `.next-local`
- `.next-user`

If build/dev fails with `EACCES .../.next*/trace`, run:
```bash
sudo chown -R $USER:$USER .next .next-local .next-user 2>/dev/null || true
rm -rf .next .next-local .next-user
```

Then run:
```bash
npm run dev
```

## 13) Validation Status

- TypeScript check passes:
  - `npx tsc --noEmit`
- `next lint` currently triggers Next.js interactive migration prompt in this repo
  - not used as blocking CI signal yet

## 14) Playwright E2E Coverage

The repo now includes a Playwright suite for the current admin UI under:
- `playwright.config.ts`
- `tests/e2e/*`
- `tests/fixtures/*`
- `docs/playwright-user-flows.md`

Current automated inventory:
- `tests/e2e/auth.spec.ts`: 2 tests
- `tests/e2e/blockers.spec.ts`: 1 test
- `tests/e2e/smoke.spec.ts`: 9 tests
- `tests/e2e/users.spec.ts`: 2 tests
- `tests/e2e/clients.spec.ts`: 4 tests
- `tests/e2e/templates.spec.ts`: 5 tests
- `tests/e2e/onboarding.spec.ts`: 3 tests

Current total:
- `26` Playwright tests

Required Playwright env:
```bash
PLAYWRIGHT_BASE_URL=http://localhost:3000
PLAYWRIGHT_API_BASE_URL=http://localhost:3000/api/backend
PLAYWRIGHT_DATABASE_URL=postgres://onboarding:onboarding@localhost:5432/onboarding?sslmode=disable
PW_MEDIDO_ADMIN_EMAIL=seed.admin@local.dev
PW_MEDIDO_ADMIN_PASSWORD=SeedUser123!
PW_CLIENT_ADMIN_EMAIL=seed.account.manager@local.dev
PW_CLIENT_ADMIN_PASSWORD=SeedUser123!
PW_MEDIDO_ONBOARDING_MANAGER_EMAIL=seed.onboarding.manager@local.dev
PW_MEDIDO_ONBOARDING_MANAGER_PASSWORD=SeedUser123!
PW_CLIENT_MEMBER_EMAIL=seed.viewer@local.dev
PW_CLIENT_MEMBER_PASSWORD=SeedUser123!
```

Notes:
- Tests drive the UI through the frontend proxy route `/api/backend/*`.
- API-backed setup helpers create disposable records before certain tests.
- Cleanup is automatic after each test through `tests/fixtures/cleanup.ts`.
- `playwright.config.ts` sets `workers: 1`; keep it serial unless test data isolation is redesigned.
- If the frontend server is already running, use `PLAYWRIGHT_SKIP_WEBSERVER=1` to stop Playwright from starting a second dev server.
- Every suite run refreshes `docs/performance-report.html` through the custom Playwright reporter at `tests/reporters/performance-html-reporter.cjs`.

Primary docs:
- `docs/playwright-user-flows.md`: full flow inventory, debug mode, cleanup rules, performance report details, and backlog gaps
- `docs/repo-map.md`: complete repo map and change summary
- `README.md`: quick-start E2E commands and env setup

## 15) How To Extend Safely

When adding new backend endpoints:
1. Add/extend payload + response types in `types/index.ts`
2. Add API call in page/component via `apiRequest(...)`
3. Reuse existing error normalization/toasts
4. Keep IDs selected from list/catalog APIs (no hardcoded UUIDs)
5. Re-run:
```bash
npx tsc --noEmit
```

## 16) Suggested Next Improvements

- Add reusable data hooks (`useClients`, `useTemplates`, etc.) to reduce duplicate page logic
- Add stronger form validation with zod/react-hook-form
- Add active-tab styling in top admin nav
- Add optimistic updates for reorder interactions
- Add backend migration coverage for stale local database volumes; the current backend code expects `client.onboarding_manager_user_id`
- Migrate deprecated `next lint` to the ESLint CLI so linting is non-interactive

---

Owner handoff summary:
- The app is operational for admin template/client management, client-safe onboarding views, and blocker workflows with current APIs.
- Data flow and contracts are centralized.
- No fake endpoints were introduced.

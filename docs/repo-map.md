# Repository Map

This document maps the current frontend repository after the auth/session and role-routing work.

## Current Product Surface

- Login and access control: `/login`, `/access-denied`
- Admin workspace: `/admin`, `/admin/profile`
- Client Admin workspace: `/account-manager`, `/account-manager/profile`
- Medido Onboarding Manager workspace: `/onboarding-manager`, `/onboarding-manager/profile`
- Client Member workspace: `/viewers`, `/viewers/profile`
- Client directory and detail: `/admin/clients`, `/admin/clients/[client_id]`
- Client-safe workspace: `/client`, `/client/[client_id]`
- User management: `/admin/users`
- Template management: `/admin/templates`, `/admin/templates/new`, `/admin/templates/[template_id]`
- Phase template catalog: `/admin/phases`, `/admin/phases/[phase_template_id]`
- Step template catalog: `/admin/steps`
- Health and backend proxy routes: `/api/health`, `/api/backend/*`

## Recent Merge Summary

- Admin client detail keeps the edit-client modal and now includes a `Client View` link.
- Client-view routes were added under `app/client`.
- Step blocker contracts and UI flows were added to shared types and onboarding pages.
- The shared modal combines portal mount safety with scroll containment for long dialogs.
- Role-aware login, profile, access-denied, and logout-confirmation flows are now part of the app shell.
- Playwright includes auth/session coverage and now runs `26` tests serially.
- The generated performance report is refreshed by every Playwright run.

## Root Files

- `package.json`: npm scripts and dependency declarations.
- `package-lock.json`: locked npm dependency graph.
- `next.config.mjs`: Next config; `NEXT_DIST_DIR` can override the default `.next-role-local` dist dir.
- `tsconfig.json`: TypeScript config, including generated Next route types under `.next-role-local/types`.
- `playwright.config.ts`: Playwright config, custom reporter wiring, web server config, and `workers: 1`.
- `Dockerfile.dev`: multi-stage Dockerfile for development and production targets.
- `docker-compose.yml`: frontend-only compose service.
- `.env.example`: example runtime env values.
- `next-env.d.ts`: generated Next TypeScript references.
- `README.md`: setup, run commands, high-level repo usage.
- `README-HANDOFF.md`: transfer notes, API coverage, known environment issues.

## App Directory

- `app/layout.tsx`: root HTML/body layout and theme provider.
- `app/page.tsx`: root redirect/entry into the login route.
- `app/globals.css`: global design system, admin/client layout styles, modal styles, flow cards, responsive rules.
- `app/api/health/route.ts`: checks backend health through `NEXT_PUBLIC_API_BASE_URL`.
- `app/api/backend/[...path]/route.ts`: same-origin proxy to the backend API.
- `app/login/page.tsx`: login screen and session restoration entry.
- `app/access-denied/page.tsx`: forbidden-route fallback with workspace redirect.
- `app/admin/layout.tsx`: admin shell, dev user provider, toast provider, protected gate.
- `app/admin/loading.tsx`: admin route loading state.
- `app/admin/page.tsx`: dashboard summary and quick navigation.
- `app/admin/clients/page.tsx`: client list, create client modal, duplicate confirmation, onboarding quick action.
- `app/admin/clients/[client_id]/page.tsx`: client detail, edit client modal, template assignment, onboarding instance workspace, client phases/steps, owners, statuses, blockers.
- `app/admin/users/page.tsx`: user list/search/create and role validation.
- `app/admin/templates/page.tsx`: onboarding template list/search/pagination/publish.
- `app/admin/templates/new/page.tsx`: new template creation flow.
- `app/admin/templates/[template_id]/page.tsx`: template detail, metadata edit, add/reuse/reorder phases, create steps.
- `app/admin/phases/page.tsx`: phase template catalog.
- `app/admin/phases/[phase_template_id]/page.tsx`: phase detail, phase metadata edit, add/reuse/reorder steps.
- `app/admin/profile/page.tsx`: admin profile and logout confirmation route.
- `app/admin/steps/page.tsx`: step template catalog and edit/delete controls.
- `app/client/layout.tsx`: client workspace shell, dev user provider, toast provider, protected gate.
- `app/client/page.tsx`: working-user-to-client resolver with manual client ID fallback.
- `app/client/[client_id]/page.tsx`: client-safe onboarding dashboard with progress, phase previews, step status updates, and blocker reporting.
- `app/account-manager/page.tsx`: placeholder Client Admin workspace.
- `app/account-manager/profile/page.tsx`: Client Admin profile and logout confirmation route.
- `app/onboarding-manager/page.tsx`: Medido Onboarding Manager workspace.
- `app/onboarding-manager/profile/page.tsx`: Medido Onboarding Manager profile and logout confirmation route.
- `app/viewers/page.tsx`: placeholder Client Member workspace.
- `app/viewers/profile/page.tsx`: Client Member profile and logout confirmation route.

## Components

### Admin Components

- `components/admin/admin-shell.tsx`: admin app shell wrapper.
- `components/admin/admin-nav.tsx`: primary admin navigation.
- `components/admin/admin-context-nav.tsx`: contextual admin route navigation.
- `components/admin/admin-primitives.tsx`: shared admin UI primitives such as page intros and status pills.
- `components/admin/dev-user-header.tsx`: header profile entry for authenticated users.
- `components/admin/profile-view.tsx`: shared profile page with user details, dev override, and logout confirmation.
- `components/admin/protected-gate.tsx`: blocks unauthenticated users and redirects forbidden role access.
- `components/admin/template-task-editor.tsx`: reusable template task form/editor.

### Providers

- `components/providers/dev-user-context.tsx`: auth/session context with `/auth/login`, `/auth/me`, logout redirect support, and dev override state.
- `components/providers/toast-context.tsx`: toast notification provider.
- `components/providers/theme-provider.tsx`: light/dark theme state.

### UI Components

- `components/ui/modal.tsx`: portal modal with mounted guard, scroll handling, Escape close, backdrop dismiss, and modal body wrapper.
- `components/ui/copy-id-button.tsx`: clipboard copy button for UUIDs.
- `components/ui/page-states.tsx`: loading and empty state panels.
- `components/ui/pagination.tsx`: reusable pagination control.

## Libraries And Types

- `lib/api.ts`: `apiRequest`, auth helpers, query serialization, same-origin proxy path, and status-aware error normalization.
- `lib/dev-user.ts`: default dev user helpers.
- `lib/format.ts`: date formatting helper.
- `lib/workspace-access.ts`: role-based workspace mapping and access checks.
- `types/index.ts`: shared TypeScript contracts for API payloads and responses, including clients, users, templates, phases, steps, onboarding instances, status updates, owner assignment, and blockers.

## Tests

- `tests/e2e/auth.spec.ts`: login, session restoration, profile-based logout.
- `tests/e2e/blockers.spec.ts`: blocker create/close/filter/reopen workflow.
- `tests/e2e/clients.spec.ts`: client creation, duplicate handling, detail navigation, edit client, list-based onboarding quick action.
- `tests/e2e/onboarding.spec.ts`: onboarding instance creation, client-specific phases/steps, owner assignment, instance replacement, status transitions, phase completion.
- `tests/e2e/smoke.spec.ts`: root redirect, role workspaces, profile navigation, protected gate, forbidden routing.
- `tests/e2e/templates.spec.ts`: template create/publish/edit, clone-on-published-edit, phase reuse, step creation/reuse/reorder.
- `tests/e2e/users.spec.ts`: user create/search/duplicate conflict and invalid role validation.
- `tests/fixtures/api.ts`: backend API helper through the frontend proxy.
- `tests/fixtures/auth.ts`: role session helpers that prefer seeded email/password login and fall back to dev auth only when explicitly configured.
- `tests/fixtures/cleanup.ts`: database cleanup in dependency-safe order, including blocker and audit tables.
- `tests/fixtures/test.ts`: shared Playwright fixtures and per-test unique prefix generation.
- `tests/reporters/performance-html-reporter.cjs`: custom reporter that writes `docs/performance-report.html`.

## Docs

- `docs/admin-ui.md`: admin and client workspace usage guide.
- `docs/playwright-user-flows.md`: exact test flow inventory, debug workflow, cleanup rules, and backlog.
- `docs/performance-report.html`: generated report from the most recent Playwright run.
- `docs/repo-map.md`: this repository map.

## Runtime Data Flow

1. A page/component calls `apiRequest(...)`.
2. The request goes to same-origin `/api/backend/*`.
3. `app/api/backend/[...path]/route.ts` forwards the request to `NEXT_PUBLIC_API_BASE_URL`.
4. The proxy forwards cookies, optional bearer auth, and `X-User-Id` only when dev auth is enabled.
5. Backend identity checks, RBAC, and data mutations happen server-side.
6. UI pages show success/error feedback through `ToastProvider`.

## Local Verification

Use these checks for frontend changes:

```bash
npx tsc --noEmit --incremental false --tsBuildInfoFile /tmp/onboarding-frontend-tsbuildinfo
PLAYWRIGHT_SKIP_WEBSERVER=1 NEXT_TELEMETRY_DISABLED=1 npm run test:e2e
```

`npm run lint` currently invokes deprecated `next lint`, which prompts to configure ESLint. It is not a reliable non-interactive check until the repo migrates to the ESLint CLI.

## Environment Notes

- The frontend expects a reachable backend through `NEXT_PUBLIC_API_BASE_URL`.
- Playwright cleanup requires `PLAYWRIGHT_DATABASE_URL` pointed at the same backend database.
- The sibling backend currently expects `client.onboarding_manager_user_id`; stale local Postgres volumes initialized before that column existed will make `/clients` return 500 until migrated or recreated.
- Old `.next*` or `tmp/onboardos-next*` folders owned by another user can block builds with `EACCES`. Recreate or fix ownership of those generated folders when needed.

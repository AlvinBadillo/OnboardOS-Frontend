# Admin UI

## Overview

This frontend provides a practical workspace for managing clients, onboarding templates, phase templates, step templates, live onboarding instances, and client-visible onboarding progress.

Recent merge changes:
- Admin client detail keeps the existing edit-client modal and adds a `Client View` link into the client-safe route.
- Client routes are now present under `/client` and `/client/[client_id]`.
- Step blockers can be created, viewed, updated, closed, and filtered from onboarding task rows.
- Shared modal behavior supports long forms and blocker dialogs without losing scroll access.

Current onboarding lifecycle behavior:
- Templates are reusable blueprints.
- Onboarding instances are client-specific live copies created from a published template.
- A client can start onboarding when it does not currently have a live instance (`active` or `not_started`).
- Replacing a current onboarding flow is done by deleting the current instance first, then assigning a new published template.
- Admin users can add client-specific phases, add client-specific steps, assign task owners, update step statuses, complete phases, and override-complete phases when needed.
- Client users can use the client workspace to view progress, update allowed step statuses, and report blockers.

Template detail workflow:
- Template detail supports top-level metadata edits through a dedicated `Edit` modal instead of inline form editing.
- Editing metadata on a published template preserves the existing backend versioning rule by cloning the published template into a new draft first.
- Template detail supports drag-and-drop phase reordering and still persists through the existing phase reorder endpoint.
- Template detail can add a reusable step directly into any phase through the `Create Step` modal or the phase preview modal.
- The `Add Phase` form still creates a brand-new reusable phase plus its initial task set.

Modal behavior:
- Shared modals now keep the header visible and scroll the body content when forms exceed the viewport height.
- This is especially important for client create/edit dialogs, which include lower fields like billing address and notes.
- The modal backdrop uses a generic `Dismiss modal` accessible label so action buttons such as `Close Blocker` remain unambiguous to tests and screen readers.

Routes:
- `/admin` Dashboard
- `/admin/clients`
- `/admin/clients/[client_id]`
- `/admin/templates`
- `/admin/templates/new`
- `/admin/templates/[template_id]`
- `/admin/phases`
- `/admin/phases/[phase_template_id]`
- `/admin/steps`
- `/client`
- `/client/[client_id]`

## Admin Client Detail

`/admin/clients/[client_id]` is the most complete operational page. It supports:

- Viewing client contact and billing metadata.
- Editing the client record, including draft/active status.
- Starting onboarding from a published template.
- Switching between existing onboarding instances for the client.
- Removing the current onboarding instance after explicit confirmation.
- Viewing the live instance flow as cards and phase preview modals.
- Creating client-specific phases and initial steps.
- Creating additional client-specific steps.
- Moving, editing, and deleting client-specific phases.
- Updating step status.
- Assigning step owners.
- Creating blockers for a step.
- Updating or closing blockers with resolution notes.
- Filtering blockers by active, closed, or all.

## Client Workspace

`/client` resolves the working user into a client dashboard. The lookup order is:

1. Fetch the current user by ID and read `client_id` or nested client relation data.
2. Search the user directory as a fallback.
3. Infer the client from accessible onboarding instances if role constraints block the direct user lookup.
4. Allow manual client ID entry when the relation cannot be resolved.

`/client/[client_id]` is a client-safe view of onboarding progress. It intentionally hides admin-only controls such as template assignment, owner assignment, phase mutation, and onboarding deletion. It allows:

- Selecting existing onboarding instances.
- Reading pipeline progress and phase previews.
- Updating step status to allowed client-facing statuses.
- Creating blockers for a step.
- Viewing active, closed, or all blockers.

## Dev User Header (`X-User-Id`)

- No login page is used.
- Every protected request includes `X-User-Id`.
- Set it from the top bar input **Dev User Header (X-User-Id)**.
- The value is stored in `localStorage` under `dev_user_id_header`.
- If missing, pages are blocked with an inline prompt.

## Networking

- Browser requests use same-origin `/api/backend/*`.
- Next.js route handler proxies to backend base URL (`NEXT_PUBLIC_API_BASE_URL`).
- This avoids browser CORS issues.

## Run

1. Set env vars (`.env` or `.env.local`):
```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
```
2. Install deps:
```bash
npm install
```
3. Start dev server:
```bash
npm run dev
```
4. Open:
```text
http://localhost:3000/admin
```

## Error Handling

UI maps backend errors as:
- `400`: validation failed
- `401`: missing `X-User-Id`
- `403`: insufficient permissions
- `404`: not found
- `409`: conflict + backend detail/matches when provided

## Related Docs

- [README.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/README.md): setup, scripts, and high-level feature list
- [README-HANDOFF.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/README-HANDOFF.md): transfer notes and API coverage
- [docs/repo-map.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/repo-map.md): repository inventory
- [docs/playwright-user-flows.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/playwright-user-flows.md): automated browser-flow documentation

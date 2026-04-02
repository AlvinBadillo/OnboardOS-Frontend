# Admin UI

## Overview

This frontend provides a practical admin workspace for managing clients, onboarding templates, phase templates, and step templates.

Current onboarding lifecycle behavior:
- Templates are reusable blueprints.
- Onboarding instances are client-specific live copies created from a published template.
- A client can start onboarding when it does not currently have a live instance (`active` or `not_started`).
- Replacing a current onboarding flow is done by deleting the current instance first, then assigning a new published template.

Template detail workflow:
- Template detail supports top-level metadata edits through a dedicated `Edit` modal instead of inline form editing.
- Editing metadata on a published template preserves the existing backend versioning rule by cloning the published template into a new draft first.
- Template detail supports drag-and-drop phase reordering and still persists through the existing phase reorder endpoint.
- Template detail can add a reusable step directly into any phase through the `Create Step` modal or the phase preview modal.
- The `Add Phase` form still creates a brand-new reusable phase plus its initial task set.

Modal behavior:
- Shared modals now keep the header visible and scroll the body content when forms exceed the viewport height.
- This is especially important for client create/edit dialogs, which include lower fields like billing address and notes.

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

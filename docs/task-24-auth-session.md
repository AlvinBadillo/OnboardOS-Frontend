# Task 24: Frontend Login And Session Flow

## Scope Implemented

- Added `/login` as the frontend entry route.
- Added session restoration through `GET /api/backend/auth/me`.
- Updated protected API calls to use the backend session cookie through the Next proxy.
- Restricted dev-only `X-User-Id` forwarding to `NEXT_PUBLIC_DEV_AUTH_ENABLED=true`.
- Added role-aware workspace routing:
  - `medido_admin` -> `/admin`
  - `client_admin` -> `/account-manager`
  - `medido_onboarding_manager` -> `/onboarding-manager`
  - `client_member` -> `/viewers`
- Added `/access-denied` for forbidden route handling.
- Added profile pages per workspace:
  - `/admin/profile`
  - `/account-manager/profile`
  - `/onboarding-manager/profile`
  - `/viewers/profile`
- Moved logout into the profile page and added a confirmation modal.

## Runtime Flow

1. The root route `/` redirects to `/login`.
2. `AuthProvider` restores the active session with `/api/backend/auth/me`.
3. Successful login posts email/password to `/api/backend/auth/login`.
4. The backend sets an HttpOnly session cookie.
5. `ProtectedGate` blocks anonymous access and redirects forbidden role access to `/access-denied`.
6. `workspaceForUser(...)` selects the correct workspace for the authenticated role.
7. Logout is confirmed from the profile page, calls `/api/backend/auth/logout`, clears dev override state, and returns to `/login`.

## Key Files

- `app/login/page.tsx`: login screen and redirect logic
- `app/access-denied/page.tsx`: forbidden-route page
- `app/api/backend/[...path]/route.ts`: backend proxy, cookie forwarding, and 204-safe logout proxying
- `components/providers/dev-user-context.tsx`: auth/session state, login, logout, refresh, dev override
- `components/admin/protected-gate.tsx`: unauthenticated/forbidden route gate
- `components/admin/profile-view.tsx`: shared profile page and logout confirmation
- `components/admin/dev-user-header.tsx`: header profile entry
- `lib/workspace-access.ts`: role-to-workspace mapping
- `tests/e2e/auth.spec.ts`: login and logout flow coverage
- `tests/e2e/smoke.spec.ts`: root redirect, role workspaces, access-denied routing, profile navigation

## Environment

Frontend:

```bash
NEXT_PUBLIC_API_BASE_URL=http://localhost:8080
NEXT_PUBLIC_DEV_AUTH_ENABLED=false
```

Local seeded credentials for browser tests and manual verification:

```bash
PW_MEDIDO_ADMIN_EMAIL=seed.admin@local.dev
PW_MEDIDO_ADMIN_PASSWORD=SeedUser123!
PW_CLIENT_ADMIN_EMAIL=seed.account.manager@local.dev
PW_CLIENT_ADMIN_PASSWORD=SeedUser123!
PW_MEDIDO_ONBOARDING_MANAGER_EMAIL=seed.onboarding.manager@local.dev
PW_MEDIDO_ONBOARDING_MANAGER_PASSWORD=SeedUser123!
PW_CLIENT_MEMBER_EMAIL=seed.viewer@local.dev
PW_CLIENT_MEMBER_PASSWORD=SeedUser123!
```

## Notes

- Production flow should use backend-authenticated sessions, not `X-User-Id`.
- Dev auth remains available only as an explicit local override.
- The profile page owns logout so the workspace shell does not show stale signed-in controls during sign-out.

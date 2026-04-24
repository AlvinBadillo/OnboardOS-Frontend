# Onboarding Frontend (Docker)

This repository provides a Docker-based Next.js setup for local frontend development. The frontend runs inside a container with hot reload support, allowing for seamless development without requiring local Node.js installation.

---

## Overview

- Next.js app-router frontend for the onboarding admin and client workspaces
- Docker-based local development with hot reload via volumes
- Same-origin backend proxy through `/api/backend/*`
- Dev-only `X-User-Id` header workflow for local role testing
- Admin UI for clients, users, onboarding templates, phase templates, step templates, onboarding instances, step owners, and blockers
- Client-safe workspace at `/client` and `/client/[client_id]`
- Playwright E2E suite with generated performance reporting
- Multi-stage Dockerfile supporting development and production

---

## Recent Merge Changes

The current tree includes the merged admin/client workspace work:

- `/admin/clients/[client_id]` keeps admin client editing and adds a `Client View` link.
- `/client` resolves the current working user to a client dashboard, with manual client ID fallback.
- `/client/[client_id]` provides a client-safe onboarding workspace with progress, step status updates, and blocker reporting.
- Step blockers are now modeled in `types/index.ts`, shown in both admin and client workflows, and covered by Playwright.
- Shared `Modal` behavior keeps the mounted portal guard, body/header scroll handling, and an unambiguous dismiss backdrop label.
- Playwright now runs serially by default because the suite mutates one shared backend database and cleanup is not parallel-safe.
- The automated suite currently contains `18` tests.

---

## Build Command

Build the frontend Docker image:
```
docker compose up --build
```
This command builds the frontend image and starts the development server.

---

## Run Command

Start the frontend with Docker Compose:
```
docker compose up
```
Run in detached mode:
```
docker compose up -d
```
Stop services:
```
docker compose down
```
Check running containers:
```
docker compose ps
```

---

## Run with docker run (Alternative)

If not using Docker Compose, start the frontend manually:
```
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:8080 \
  -v $(pwd):/app \
  -v /app/node_modules \
  onboarding-frontend:dev
```

---

## Required Environment Variables

The frontend expects the following environment variable:

NEXT_PUBLIC_API_BASE_URL  
Base URL for backend API calls. Must be accessible from the browser.
- **Docker (Mac)**: `http://host.docker.internal:8080`
- **Local (without Docker)**: `http://localhost:8080`

---

## Environment Setup

Create a `.env.local` file in the project root:
```
NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:8080
```

Copy from example:
```
cp .env.example .env.local
```

---

## Changing API Base URL

### With Docker Run

Pass the environment variable:
```
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:8080 \
  onboarding-frontend:dev
```

For non-Docker backend, use:
```
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_BASE_URL=http://your-backend-url:8080 \
  onboarding-frontend:dev
```

### With Docker Compose

Update `docker-compose.yml`:
```yaml
environment:
  NEXT_PUBLIC_API_BASE_URL: "http://host.docker.internal:8080"
```

For non-Docker backend or different URL:
```yaml
environment:
  NEXT_PUBLIC_API_BASE_URL: "http://your-backend-url:8080"
```

### With .env.local

Edit `.env.local`:
```
NEXT_PUBLIC_API_BASE_URL=http://host.docker.internal:8080
```

Or for non-Docker backend:
```
NEXT_PUBLIC_API_BASE_URL=http://your-backend-url:8080
```

---

## Project Structure (Frontend)

- `app/`: Next.js app router pages, layouts, and route handlers
- `app/admin/`: protected admin workspace
- `app/client/`: protected client workspace
- `app/api/backend/[...path]/route.ts`: backend proxy
- `app/api/health/route.ts`: frontend/backend health check
- `components/admin/`: admin shell, navigation, protected gate, dev user header, primitives
- `components/providers/`: theme, toast, and dev-user context providers
- `components/ui/`: shared modal, pagination, copy ID, loading/empty states
- `lib/`: API helper, date formatting, default dev user helper
- `types/`: shared frontend TypeScript contracts
- `tests/e2e/`: Playwright browser workflows
- `tests/fixtures/`: Playwright API/auth/cleanup fixtures
- `tests/reporters/`: generated performance report reporter
- `docs/`: admin guide, Playwright flow inventory, repo map, and generated performance report
- `Dockerfile.dev`: multi-stage development/production container configuration
- `docker-compose.yml`: local frontend container orchestration

For a file-by-file inventory, see [docs/repo-map.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/repo-map.md).

---

## Production Build

Build the production stage:
```
docker build -f Dockerfile.dev --target production -t onboarding-frontend:prod .
```

Run the production image:
```
docker run -p 3000:3000 \
  -e NEXT_PUBLIC_API_BASE_URL=http://your-backend-url:8080 \
  onboarding-frontend:prod
```

---

## Quick Start

1. Copy environment file:
```
cp .env.example .env.local
```
2. Build and start services:
```
docker compose up --build
```
3. Access the frontend:
```
http://localhost:3000
```

---

## Admin UI

- Main route: `http://localhost:3000/admin`
- No login/auth pages are used.
- Set **Dev User Header (X-User-Id)** in the top bar. This value is saved in `localStorage`.
- All backend calls go through Next proxy route `/api/backend/*` and forward to `NEXT_PUBLIC_API_BASE_URL` (default `http://localhost:8080`).

Implemented admin sections:
- Dashboard
- Clients (list/search/pagination/create/detail/edit + duplicate-confirm flow)
- Onboarding Templates (list/search/pagination/create/detail + add phase/reuse phase/reorder phases)
- Phase Template Catalog (list + detail with edit/delete/reorder steps/add step/reuse step)
- Step Template Catalog (list + edit + delete + jump to phase)
- Onboarding Instance Workspace (start/load/delete instance, create/edit/delete client phases, create client steps, assign owners, update statuses, complete phases)
- Step Blockers (create, update, close, filter active/closed/all)

Implemented client sections:
- `/client`: resolves the working user to a client dashboard or allows manual client ID entry
- `/client/[client_id]`: client-safe onboarding progress, phase preview, step status updates, and blocker reporting

See [docs/admin-ui.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/admin-ui.md) for detailed usage.
See [docs/playwright-user-flows.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/playwright-user-flows.md) for the frontend UI-testing flow inventory and Playwright coverage targets.
See [docs/repo-map.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/repo-map.md) for the current repository inventory.
For full project transfer documentation, see [README-HANDOFF.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/README-HANDOFF.md).

---

## Playwright E2E

Playwright scaffolding lives under:

- `playwright.config.ts`
- `tests/e2e`
- `tests/fixtures`

Add these vars to `.env.local` before running browser tests:

```bash
PLAYWRIGHT_BASE_URL=http://localhost:3000
PLAYWRIGHT_API_BASE_URL=http://localhost:3000/api/backend
PLAYWRIGHT_DATABASE_URL=postgres://onboarding:onboarding@localhost:5432/onboarding?sslmode=disable
PW_ADMIN_USER_ID=<uuid>
PW_ACCOUNT_MANAGER_USER_ID=<uuid>
PW_ONBOARDING_MANAGER_USER_ID=<uuid>
PW_VIEWER_USER_ID=<uuid>
```

Notes:

- `PW_*_USER_ID` values must be real backend user UUIDs with the matching roles.
- The browser suite assumes the backend is already reachable through `NEXT_PUBLIC_API_BASE_URL`.
- Tests use the frontend proxy route `/api/backend/*` for setup and assertions.
- Tests are self-enclosed: after each test, the shared fixture deletes any users, clients, templates, onboarding instances, and audit rows created with that test's unique prefix.
- Automatic cleanup requires `PLAYWRIGHT_DATABASE_URL` to point at the same PostgreSQL database used by the backend under test.
- The suite runs with `workers: 1` by default in `playwright.config.ts` because tests create and mutate shared backend data.
- If you already have the frontend dev server running, set `PLAYWRIGHT_SKIP_WEBSERVER=1` before running the suite so Playwright reuses the existing app instead of starting another one.

Commands:

```bash
npm run test:e2e
npm run test:e2e:ui
npm run test:e2e:headed
```

Each `npm run test:e2e` run also refreshes the generated frontend performance report:

```text
docs/performance-report.html
```

Current automated inventory:

- `tests/e2e/blockers.spec.ts`: 1 test
- `tests/e2e/smoke.spec.ts`: 3 tests
- `tests/e2e/users.spec.ts`: 2 tests
- `tests/e2e/clients.spec.ts`: 4 tests
- `tests/e2e/templates.spec.ts`: 5 tests
- `tests/e2e/onboarding.spec.ts`: 3 tests

Current total: `18` Playwright tests.

### Debug Mode

Recommended while investigating failures:

```bash
npx playwright test --project=chromium --workers=1
```

Run one file in debug mode:

```bash
npx playwright test tests/e2e/onboarding.spec.ts --project=chromium --workers=1 --debug
```

Run one specific test in debug mode:

```bash
npx playwright test -g "redirects root to /admin" --project=chromium --workers=1 --debug
```

Useful debug tools:

- `--debug`: opens the Playwright inspector and pauses step by step
- `npm run test:e2e:ui`: opens UI mode for interactive reruns and trace inspection
- `npm run test:e2e:headed`: runs Chromium visibly without the inspector
- `npx playwright show-trace test-results/<trace.zip>`: opens a saved failure trace

For a test-by-test description of what the suite covers, see [docs/playwright-user-flows.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/playwright-user-flows.md).

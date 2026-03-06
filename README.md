# Onboarding Frontend (Docker)

This repository provides a Docker-based Next.js setup for local frontend development. The frontend runs inside a container with hot reload support, allowing for seamless development without requiring local Node.js installation.

---

## Overview

- Next.js runs in a Docker container
- Development mode with hot reload via volumes
- Suitable for local development environments
- Supports both Docker Compose and direct docker run usage
- Communicates with backend via configurable API base URL
- Multi-stage build supporting development and production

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

app/  
Next.js app directory with pages and layouts

Dockerfile.dev  
Multi-stage development container configuration

docker-compose.yml  
Local development infrastructure orchestration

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
- Clients (list/search/pagination/create/detail + duplicate-confirm flow)
- Onboarding Templates (list/search/pagination/create/detail + add phase/reuse phase/reorder phases)
- Phase Template Catalog (list + detail with edit/delete/reorder steps/add step/reuse step)
- Step Template Catalog (list + edit + delete + jump to phase)

See [docs/admin-ui.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/docs/admin-ui.md) for detailed usage.
For full project transfer documentation, see [README-HANDOFF.md](/home/alvin-badillo/Desktop/Capstone/onboarding-frontend/README-HANDOFF.md).

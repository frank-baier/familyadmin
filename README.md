# FamilyAdmin

Self-hosted family management app — tasks, recipes, meal planning, and travel. Deployed on Hetzner via Docker Compose + Caddy.

## Stack

| Layer | Tech |
|-------|------|
| Backend | Spring Boot 3.5, Java 21, PostgreSQL 16 |
| Frontend | Next.js 16, React 19, app-foundation design system, Tailwind CSS 4 |
| Infra | Docker Compose, Caddy (auto-HTTPS), Hetzner Cloud |

---

## Local Development

### Prerequisites

- Docker Desktop (for postgres + mailpit)
- Java 21 + Maven
- Node.js 20

### Start dev dependencies

```bash
docker compose up -d
```

Starts PostgreSQL on port 5432 and Mailpit on port 8025.

### Backend

```bash
cd backend
mvn spring-boot:run -Dspring-boot.run.profiles=dev
```

API available at `http://localhost:8080`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

App available at `http://localhost:3000`.

---

## Production Deployment (Hetzner)

### Connect to server

```bash
ssh root@178.104.152.16
```

### First-time setup

```bash
# Copy and fill in environment variables
cp .env.example .env
nano .env

```

Then deploy from your own machine (next section).

### Deploy an update

GitHub Actions tests every push to `main` and builds one image per service
(`ghcr.io/frank-baier/familyadmin:<service>-<commit>`). The server only downloads them.

```bash
./deploy.sh            # latest commit on origin/main; waits for GitHub, needs `gh` and SSH access
./deploy.sh <commit>   # any earlier commit that has images, to roll back
```

Nothing goes live if a test or build failed. Rolling back does not undo database migrations.

### Monitor running containers

```bash
# Status overview
docker compose -f docker-compose.prod.yml ps

# Live resource usage (CPU / RAM)
docker stats

# Logs — single service
docker compose -f docker-compose.prod.yml logs -f backend
docker compose -f docker-compose.prod.yml logs -f frontend

# Logs — all services combined
docker compose -f docker-compose.prod.yml logs -f
```

### Restart a single service

```bash
docker compose -f docker-compose.prod.yml restart backend
```

---

## Environment Variables

| Variable | Description |
|----------|-------------|
| `APP_DOMAIN` | Your domain (e.g. `familyadmin.example.com`) |
| `DATABASE_URL` | `jdbc:postgresql://postgres:5432/familyadmin` |
| `DATABASE_USERNAME` | Postgres user |
| `DATABASE_PASSWORD` | Postgres password |
| `JWT_SECRET` | Random string, min 64 characters |
| `APP_FRONTEND_URL` | `https://<your-domain>` (used in notification links) |
| `NEXT_PUBLIC_API_URL` | `https://<your-domain>` (build-time, baked into the frontend images: repository variable in GitHub, Settings → Variables) |
@
---

## Architecture

```
Browser
  └── Caddy (80/443, auto-HTTPS)
        ├── /api/*  →  backend:8080  (Spring Boot)
        └── /*      →  frontend:3000 (Next.js)
                              │
                        PostgreSQL:5432
```

Single-domain path routing — no CORS issues between frontend and backend.

### Auth

- Login returns a short-lived JWT (15 min) in the response body
- An HttpOnly refresh cookie is set alongside it; it lasts a week from its last use; the recipes app alone stays signed in for a year per device
- The frontend stores the access token in memory only (no localStorage)
- `apiFetch()` auto-refreshes on 401 responses
- Logout invalidates the refresh token JTI in the database

---

## Database Migrations

Managed by Flyway. Never edit existing migrations — always add a new file:

```
backend/src/main/resources/db/migration/V{N+1}__description.sql
```


Query the database
docker compose -f docker-compose.prod.yml exec postgres psql -U familyadmin -c "SELECT name, email, role FROM users;"

See logs
docker compose -f docker-compose.prod.yml logs backend | grep -i "notification\|assigned" | tail -20                                                    



claude plugin marketplace update 

claude plugin install frontend-design@claude-plugins-official                                                                                                               

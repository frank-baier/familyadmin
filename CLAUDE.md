# FamilyAdmin — Claude Code Context

## Project Overview

FamilyAdmin is a self-hosted family management app. It covers tasks, recipes and meal planning, travel, notes, documents (archive, AI chat, tax), finance and sport for a single family. Deployed on Hetzner via Docker Compose + Caddy.

## Repository Structure

```
familyadmin/
├── backend/          # Spring Boot 3 + Java 21 REST API
├── frontend/         # npm workspaces: Next.js 16 + React 19 (App Router)
│   ├── apps/portal/      #   <domain>: login, dashboard, profile, admin pages
│   ├── apps/<module>/    #   one app per module on <module>.<domain>: tasks, recipes,
│   │                     #   travel, notes, documents, finance, sport
│   └── packages/shared/  #   @familyadmin/shared: api, auth, user context, module
│                         #   routing, proxy, app shell, nav, login page, layouts, globals.css
├── docker-compose.yml          # Dev (postgres + mailpit)
├── docker-compose.prod.yml     # Prod (postgres, backend, ollama, portal + one frontend per module, caddy)
└── Caddyfile                   # Reverse proxy routing
```

---

## Backend (Spring Boot 3, Java 21, Maven)

### Tech Stack
- **Java 21** with virtual threads enabled
- **Spring Boot 3.5** — Web, Security, Data JPA, Actuator
- **PostgreSQL 16** via Flyway migrations
- **JWT** (Nimbus JOSE) — 15-min access tokens + HttpOnly refresh cookies (7 days per device, from the last use)
- **Lombok** — code generation

### Package Structure

One backend, organised by module (`de.baier.familyadmin.<module>`). Each module package holds its controllers, services, repositories, entities, DTOs and schedulers side by side.

| Package | Content |
|---------|---------|
| `auth/` | Login, refresh tokens (RefreshTokenService), one-year recipe sessions (RecipeSessionService, RecipesScope), JwtService |
| `user/` | User entity, roles, profile, admin user management |
| `notification/` | E-mail notifications, `ModuleLinks` |
| `ai/` | Ollama and Anthropic clients, credit alerts, portfolio analysis LLM |
| `tasks/` `recipes/` `travel/` `notes/` `documents/` `finance/` `sport/` | One package per module (documents includes the RAG chat) |
| `tax/` | Steuer-Assistent of the documents app (`/api/documents/tax`, page `/documents/steuer`): tax-folder listing from the Mac, AI checklist vs. last year, archive hints |
| `config/` `filter/` `exception/` | Security, async, JWT/API-key filters, global error handling |

Modules may use each other's public classes (e.g. travel uses `ai`), but keep module-specific code in its package. New class → put it in the module it belongs to.

### Auth Architecture

- **Access token**: Bearer JWT in Authorization header, 15-min TTL, contains email/role/name/userId
- **Refresh token**: one row per device in `refresh_tokens` (`jti` = SHA-256 of the key), sent via HttpOnly cookie; not rotated, every use extends it by 7 days
- **Recipe session**: signing in or refreshing on the recipes host also sets a one-year `recipes_session` cookie (`recipe_sessions`, RecipeSessionService). Its access token has full rights under `/api/recipes` and `/api/meal-plan` and is ignored everywhere else (RecipesScope); other APIs the recipes app needs must be added there
- **Stateless sessions**: SecurityContextHolder populated per-request by JwtAuthFilter
- **Roles**: ADMIN (full access + admin endpoints) / MEMBER (standard access)
- **Public endpoints**: the `permitAll()` list in `SecurityConfig` (auth, health check, shared recipes, ingest endpoints)
- **Admin endpoints**: @PreAuthorize("hasRole('ADMIN')") on AdminController

### Key API Endpoints

```
POST   /api/auth/login          # Returns JWT + sets refresh cookie
POST   /api/auth/refresh        # Extends the sign-in, returns new JWT
POST   /api/auth/logout         # Deletes the refresh token
POST   /api/auth/logout-all     # Signs out on every device
GET    /api/auth/me             # Current user info

GET/POST       /api/tasks               # All tasks
GET            /api/tasks/mine          # Assigned to current user
PUT/DELETE     /api/tasks/{id}
PATCH          /api/tasks/{id}/complete
PATCH          /api/tasks/{id}/checklist/{itemId}

GET/POST       /api/recipes
GET            /api/recipes/search?q=
PUT/DELETE     /api/recipes/{id}
POST           /api/recipes/import/paprika    # ZIP file import

GET/POST       /api/trips
PUT/DELETE     /api/trips/{id}
POST           /api/trips/{id}/photo
POST           /api/trips/{tripId}/key-info
DELETE         /api/trips/{tripId}/key-info/{infoId}

GET             /api/meal-plan
PUT/DELETE      /api/meal-plan/{date}/{slot}
GET/POST        /api/trips/{tripId}/itinerary
PUT/DELETE      /api/trips/{tripId}/itinerary/{entryId}
GET/POST        /api/trips/{tripId}/packing
PATCH           /api/trips/{tripId}/packing/{itemId}/toggle
DELETE          /api/trips/{tripId}/packing/{itemId}

POST    /api/admin/users        # Admin only
GET     /api/admin/users        # Admin only
PUT     /api/admin/users/{id}   # Admin only
DELETE  /api/admin/users/{id}   # Admin only
```

### Database Schema

Main tables use UUID PKs (`gen_random_uuid()`) and `created_at`/`updated_at` TIMESTAMPTZ; child tables such as `checklist_items` have no timestamps. The table below covers the original modules only; for the rest, read the migrations.

| Table | Key Columns |
|-------|-------------|
| users | email (UNIQUE), name, password (bcrypt), role (ADMIN/MEMBER), modules, google_sub |
| tasks | title, description, status (OPEN/IN_PROGRESS/DONE), assignee_id FK, due_date, completed_at |
| checklist_items | task_id FK cascade, text, done, position |
| recipes | title, servings, prep_minutes, cook_minutes, photo_url, rating (1.0–5.0 in tenths, NULL = unrated), difficulty, created_by FK |
| recipe_cookings | recipe_id FK cascade, cooked_on (one per recipe and day), cooked_by FK |
| recipe_ingredients | recipe_id FK, name, amount, unit, section, position |
| recipe_steps | recipe_id FK, text, position |
| meal_plan | plan_date, slot (BREAKFAST/LUNCH/DINNER/SNACK), recipe_id FK |
| trips | title, destination, start_date, end_date, cover_photo_url, created_by FK |
| itinerary_entries | trip_id FK, entry_date, entry_time, title, description, location, position |
| packing_items | trip_id FK, owner_id FK (NULL = shared), label, category, packed, position |
| trip_key_info | trip_id FK, label, value, position |
| task_templates | name, description, created_by FK |
| template_subtasks | template_id FK, text, position |

**Flyway migrations**: `src/main/resources/db/migration/V<n>__*.sql`
V8 seeds the initial admin user.

### Configuration

Environment variables required:
- `DATABASE_URL`, `DATABASE_USERNAME`, `DATABASE_PASSWORD`
- `JWT_SECRET` (min 64 chars)
- `APP_FRONTEND_URL` (for notification links)

Dev profile (`application-dev.properties`): local postgres on port 5432, mail via Mailpit.
HikariCP max pool = 5.

---

## Frontend (Next.js 16, React 19, TypeScript, Tailwind CSS 4)

### Tech Stack
- **Next.js 16.2** App Router, standalone output (Docker-optimized)
- **React 19** with `useActionState` for forms (no react-hook-form)
- **Design system**: app-foundation, copied into `packages/shared/src/foundation/` (do not edit); own additions in `packages/shared/src/design/`
- **Tailwind CSS 4** — base styles; its colours map to the design tokens, new code hardly needs utility classes
- **TypeScript 5**

### Route Structure

Each module is its own Next.js app in `frontend/apps/<module>/` (own container `frontend-<module>`, own host `<module>.<domain>` in the Caddyfile); paths below are relative to that app, e.g. `app/(app)/recipes/` lives in `apps/recipes/`. Every app re-exports root layout, auth layout, manifest, apple icon, login page and app shell from shared, and its `proxy.ts` calls `createProxy({ serves: ['<module>'], publicPaths })`. Links to another module use `ModuleLink` (cross-host). Build one app with `npm run build -w @familyadmin/<module>`; the Dockerfile takes build arg `APP`. Dev: `npm run dev -w @familyadmin/<module>` (on plain localhost no host redirects happen). Code in `packages/shared/src/` is imported as `@familyadmin/shared/<name>`; a new file there needs an entry in its `package.json` `exports`.

```
app/
├── (auth)/login/          # Login page (centered layout)
└── (app)/                 # Protected shell (navigation + SessionRestorer)
    ├── dashboard/         # Module overview cards
    ├── tasks/             # List, create, detail, edit
    │   └── templates/     # Task templates (list, create, edit, use)
    ├── recipes/           # Gallery, create, detail, edit
    │   └── meal-plan/     # Weekly meal planner
    ├── travel/            # Trips (list, create, detail with itinerary/packing/key-info)
    ├── admin/users/       # User management (admin only)
    └── profile/           # User profile/settings
```

### Auth Flow

1. **Login**: POST `/api/auth/login` → JWT returned in body, refresh token set as HttpOnly cookie
2. **Token storage**: Access token in **module-level memory variable** (not localStorage — prevents XSS)
3. **Session restore**: `SessionRestorer` component silently calls `/api/auth/refresh` on app shell mount using the HttpOnly cookie
4. **Auto-refresh**: `apiFetch()` intercepts 401s, refreshes token, retries original request (singleton promise prevents concurrent refreshes)
5. **Logout**: POST `/api/auth/logout`, clear memory token, browser clears cookie

### Key Lib Files

| File | Purpose |
|------|---------|
| `shared: api.ts` | `apiFetch()` + `apiFetchMultipart()` — adds auth header, auto-refresh on 401, JSON error handling |
| `shared: auth.ts` | `login()`, `logout()`, `refreshToken()`, `getCurrentUser()` |
| `shared: user-context.tsx` | React Context for current user + `sessionReady` flag |
| `lib/tasks.ts` | Task CRUD API calls |
| `lib/recipes.ts` | Recipe CRUD API calls |
| `lib/recipes-mealplan.ts` | Meal plan API calls |
| `lib/travel.ts` | Trip CRUD + photo upload |
| `lib/travel-itinerary.ts` | Itinerary entry API calls |
| `lib/templates.ts` | Task template API calls |

### API Communication

All API calls use `apiFetch<T>('/api/...', options)` from `@familyadmin/shared/api`.
- Injects `Authorization: Bearer <token>` automatically
- Sends cookies (`credentials: 'include'`) for HttpOnly refresh token
- Base URL from `NEXT_PUBLIC_API_URL` env var

### Components and Design System

Build every page from the design system, not from Tailwind classes:

- `@familyadmin/shared/foundation/Design`: Group, Row, Table, Button, Field, Select, Sheet, SectionHead, StatBand, EmptyState, Banner, …; `confirmSheet()` instead of `confirm()`; `toast()` from `foundation/toast`.
- `@familyadmin/shared/design/Page`: `Page` (title, back, actions, `narrow` for forms), `HeadAction`, `ErrorNote`, `LoadingRows`, `useSubmit`, `useDesk`.
- `@familyadmin/shared/design/DesignAppShell`: sidebar (from 900 px), phone tab bar and the navigation entries per module.
- Own CSS: `design/design.css`, classes `.fa-*`, only `--ds-*` tokens (no raw colours or pixels). Accent and module colours live there too.
- The app scrolls inside `<main id="main-content">`, not the window: use `pageScroller()` from `design/scroll`. Bars at the bottom edge go into `PageFooter` (`foundation/DesignShell`).
- `Table` only on desktop (`useDesk()`), `Group`/`Row` on phones. Light mode only.

| Directory | Components |
|-----------|-----------|
| `tasks: components/tasks/` | TaskForm, ChecklistEditor, TemplateForm |
| `recipes: components/recipes/` | RecipeForm, RecipeBody, RecipePhoto, IngredientEditor, StepEditor, RecipePicker, ImportSheet, CookSessionBar, RatingButton, CookingHistory |
| `travel: components/travel/` | TripForm, TripCover, TripMap, PackingList, TransportList, DocumentsList, HighlightsList, MergeSuggestionCard |
| `shared:` | AppShell, SessionRestorer, LoginPage, GoogleButton |

---

## Infrastructure & Deployment

### Routing (Caddy)

```
/api/*, /uploads/*  →  backend:8080        (every host)
<domain>/*          →  frontend:3000         (portal)
<module>.<domain>/* →  frontend-<module>:3000
```

`<domain>` is `APP_DOMAIN`. Each host proxies `/api` itself, so API calls stay same-origin. The refresh cookie is shared across all hosts via `AUTH_COOKIE_DOMAIN`; CORS allows `https://*.<domain>`.

### Docker Compose (Production)

- `pgvector/pgvector:pg16` — internal only, healthcheck on backend startup
- `backend` — port 8080 internal, image built from `./backend`
- `ollama` — embeddings and local fallback model
- `frontend` (portal) and `frontend-<module>` — port 3000 internal, images built from `./frontend` (build args `APP`, NEXT_PUBLIC_API_URL)
- App images come from GitHub Actions (`.github/workflows/ci.yml`): tests, then `ghcr.io/frank-baier/familyadmin:<app>-<commit>`; the server never builds. Deploy or roll back with `./deploy.sh [commit]` from the dev machine
- `caddy` — ports 80/443 external, auto-HTTPS, routes via Caddyfile

### Multi-Stage Dockerfiles

**Backend**: maven:3.9 build → eclipse-temurin:21-jre-alpine runtime
**Frontend**: node:20-alpine build (`npm ci` + `npm run build`) → node:20-alpine runtime (standalone output)

### Environment Variables (Production)

```
APP_DOMAIN=<your-domain>
POSTGRES_DB=familyadmin
POSTGRES_USER=...
POSTGRES_PASSWORD=...
JWT_SECRET=<64+ char secret>
APP_FRONTEND_URL=https://<your-domain>
NEXT_PUBLIC_API_URL=https://<your-domain>
```

---

## Development Conventions

- **Backend**: Package per module; inside it Controller → Service → Repository. No business logic in controllers.
- **Frontend**: Server components for layout, client components (`'use client'`) for interactivity. Use `useActionState` for forms.
- **New API endpoint**: Add Controller method → Service method → Repository if needed → DTO if needed.
- **New DB column**: Add Flyway migration `V{N+1}__description.sql`. Never edit existing migrations.
- **New frontend route**: Create `app/(app)/<route>/page.tsx` in the module's app. Add to the navigation in `design/DesignAppShell.tsx` (shared) if user-facing.
- **Backend links into the UI**: build them with `ModuleLinks.of(appUrl, "<module>", path)`, not `appUrl + path`.
- **Auth in frontend**: Always use `apiFetch` from `@familyadmin/shared/api`, never raw `fetch`.
- **Admin features**: Guard with `@PreAuthorize("hasRole('ADMIN')")` on backend; check `user?.role === 'ADMIN'` on frontend.


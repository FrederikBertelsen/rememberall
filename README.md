# RememberAll

A collaborative todo list application with real-time sharing, built with a .NET 10 backend and a SvelteKit frontend. Share lists with others, manage tasks together, and stay organized — all wrapped in a mobile-first PWA with dark and light themes.

## Features

- **User Authentication** — Secure registration and login with HttpOnly cookie-based sessions
- **Todo List Management** — Create, rename, and organize multiple lists
- **Collaborative Sharing** — Share lists with other users via an invite system with granular access control
- **List Settings** — Rename, invite, review/revoke access and delete (or leave) from one modal
- **Todo Items** — Add, complete, and track items with completion counters
- **Safe Editing** — Items only change in an explicit edit mode with a batch save
- **Edit Presence** — See who is editing a list; the Edit button is soft-locked while someone else is editing
- **Themes** — Follows the OS by default, with manual light/dark override
- **PWA Support** — Installable as a standalone app with offline-capable service worker
- **Multi-language** — English and Danish localization built-in
- **Mobile-First Design** — Minimal UI, optimized for touch interaction
- **Dockerized Deployment** — Run the entire stack with a single command

## Architecture

```
Browser ──► SvelteKit (proxy) ──► .NET 10 API ──► SQLite
```

The frontend uses a **secure proxy pattern**: all API requests go through the SvelteKit server, which forwards them to the .NET backend. This keeps the backend URL hidden from the browser, simplifies CORS handling, and enables HttpOnly cookies to work securely.

> **Note:** The backend is never directly exposed to the browser. All communication flows through the frontend proxy at `/api`.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| **Backend** | .NET 10 (LTS), ASP.NET Core, Entity Framework Core 10, SQLite |
| **Backend Auth** | Cookie-based authentication, ASP.NET Core Identity password hashing |
| **Backend Docs** | Swagger / OpenAPI (Swashbuckle) |
| **Frontend** | SvelteKit 2, Svelte 5, TypeScript |
| **Styling** | Tailwind CSS 4 |
| **PWA** | Service Worker, Web App Manifest |
| **Infrastructure** | Docker, Docker Compose |

## Getting Started

### Prerequisites

- [Docker](https://docs.docker.com/get-docker/) and [Docker Compose](https://docs.docker.com/compose/install/) for the containerized stack
- [.NET 10 SDK](https://dotnet.microsoft.com/download), [Node.js 24+](https://nodejs.org/) and [pnpm](https://pnpm.io/) for local development

### Quick Start

```bash
# Clone the repository
git clone <repository-url>
cd rememberall

# Start all services
docker compose up -d --build
```

The application will be available at:

- **Frontend:** http://localhost:3000
- **Backend API:** http://localhost:5000 (internal, not exposed to browser)
- **Swagger UI:** http://localhost:5000 (development only)

### Running Without Docker

**Backend:**

```bash
cd RememberAllBackend
dotnet run
```

The API starts on `http://localhost:5000` with Swagger UI at the root.

**Frontend:**

```bash
cd rememberall-frontend
pnpm install
pnpm dev
```

The frontend dev server starts on `http://localhost:5173` and proxies API requests to `http://localhost:5000/api`.

## Project Structure

```
rememberall/
├── RememberAllBackend/          # .NET 10 Web API
│   ├── src/
│   │   ├── Controllers/         # API endpoints
│   │   ├── Services/            # Business logic
│   │   ├── Repositories/        # Data access layer
│   │   ├── Entities/            # Domain models
│   │   ├── DTOs/                # Data transfer objects
│   │   ├── Middleware/          # Global exception handling
│   │   ├── Extensions/          # Validation & mapping
│   │   ├── Utilities/           # Email & password validation
│   │   └── Data/                # EF Core DbContext & migrations
│   ├── Program.cs
│   └── Dockerfile
├── RememberAllBackend.Tests/    # xUnit test suite
│   ├── Unit/                    # Unit tests (services, validators)
│   └── Integration/             # Integration tests (API endpoints)
├── rememberall-frontend/        # SvelteKit PWA
│   ├── src/
│   │   ├── lib/
│   │   │   ├── api/             # API client, types, services
│   │   │   ├── stores/          # Svelte 5 rune-based state
│   │   │   ├── components/      # Reusable UI components
│   │   │   ├── i18n/            # Internationalization
│   │   │   └── utils/           # Error handling, helpers
│   │   └── routes/              # SvelteKit pages
│   ├── static/                  # PWA icons, manifest, service worker
│   └── Dockerfile
├── scripts/
│   ├── deploy.sh                # Deploy to remote server
│   ├── download-db.sh           # Download remote database
│   └── coverage.sh              # Run tests with coverage
├── docker-compose.yml           # Production stack
└── data/                        # SQLite database (bind mount)
```

## API Endpoints

All endpoints are accessed through the frontend proxy at `/api/*`.

### Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/register` | Create a new account |
| `POST` | `/api/auth/login` | Log in and receive session cookie |
| `POST` | `/api/auth/logout` | Log out (requires auth) |
| `GET` | `/api/auth/me` | Get current user (requires auth) |
| `GET` | `/api/auth/password-requirements` | Get password validation rules |
| `DELETE` | `/api/auth/delete-account` | Delete user account (requires auth) |

### Todo Lists

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/lists` | Create a new list |
| `GET` | `/api/lists` | Get all user's lists |
| `GET` | `/api/lists/{id}` | Get a single list by ID |
| `PATCH` | `/api/lists` | Rename a list (owner only) |
| `GET` | `/api/lists/{id}/refresh` | Poll a list for changes since a timestamp |
| `DELETE` | `/api/lists/{id}` | Delete a list (owner only) |

### Edit Presence

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/lists/{id}/editing` | Enter edit mode / send a heartbeat |
| `GET` | `/api/lists/{id}/editing` | Get users currently editing the list |
| `DELETE` | `/api/lists/{id}/editing` | Leave edit mode |

> Presence is in-memory and resets when the backend restarts. Entries expire after `Presence__TimeoutSeconds` without a heartbeat; the frontend heartbeats every 30s by default (`PUBLIC_PRESENCE_HEARTBEAT_MS` to override).

### Todo Items

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/todoitems` | Create a new item |
| `GET` | `/api/todoitems/bylist/{listId}` | Get all items for a list |
| `PATCH` | `/api/todoitems` | Update an item |
| `PATCH` | `/api/todoitems/{id}/complete` | Mark item as complete |
| `PATCH` | `/api/todoitems/{id}/incomplete` | Mark item as incomplete |
| `POST` | `/api/todoitems/batch` | Batch create/update/complete/incomplete/delete |
| `DELETE` | `/api/todoitems/{id}` | Delete an item |

### Invitations

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/invites` | Send an invite to share a list |
| `GET` | `/api/invites/sent` | Get sent invites |
| `GET` | `/api/invites/received` | Get received invites |
| `PATCH` | `/api/invites/{id}/accept` | Accept an invite |
| `DELETE` | `/api/invites/{id}` | Decline or delete an invite |

### List Access

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/listaccess` | Get access permissions (optional `?listId=` filter) |
| `DELETE` | `/api/listaccess/{id}` | Remove a user's access to a list |

## Scripts

| Script | Description |
|--------|-------------|
| `scripts/deploy.sh` | Deploy the application to a remote server via SSH |
| `scripts/download-db.sh` | Download the production SQLite database from the remote server |
| `scripts/coverage.sh` | Run tests with code coverage and generate an HTML report |
| `scripts/test-class.sh` | Run tests for a specific test class |

## Testing

### Backend

The backend test suite uses **xUnit** (unit + API integration tests):

```bash
# Run all tests
dotnet test

# Run tests with code coverage report
./scripts/coverage.sh
```

The coverage report is generated with [ReportGenerator](https://github.com/danielpalme/ReportGenerator) and written to the `CoverageReport/` directory.

- **Unit tests** — Services, validators, presence store/service, and entity mapping
- **Integration tests** — Full API endpoint testing with an isolated database fixture

### Frontend

```bash
cd rememberall-frontend
pnpm run check          # svelte-check (types + Svelte diagnostics)
pnpm exec eslint src    # lint
pnpm exec prettier --check .
```

### End-to-end (Playwright)

The e2e suite runs the real stack with an iPhone 13 emulation (the app blocks desktop clients) and a throwaway SQLite database:

```bash
cd rememberall-frontend
pnpm exec playwright install webkit
pnpm run test:e2e
```

Playwright starts the backend (`:5000`, DB at `/tmp/rememberall-e2e.db`) and the Vite dev server (`:5173`) automatically. Coverage: auth, list CRUD/rename, edit-mode item batching, sharing/revoke/leave, edit-presence soft lock (two browser contexts), and themes.

CI (`.github/workflows/ci.yml`) runs backend tests and frontend check/lint/format/build on every push.

## Development

### Backend Conventions

- Repository pattern with dependency injection for data access
- Global exception middleware for standardized error responses
- Custom exception types (`NotFoundException`, `ForbiddenException`, `BusinessLogicException`, etc.)
- PATCH for partial updates, validation via DTO extension methods

### Frontend Conventions

- Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`) for reactivity
- Store files use `.svelte.ts` extension for rune support
- Service layer uses plain async functions with native `fetch`
- API client goes through the SvelteKit proxy at `/api`
- Tailwind CSS with CSS custom properties for all colors; themes are `[data-theme='light']` overrides in `src/routes/layout.css`
- Destructive/admin actions live behind the list settings modal; items are only editable in edit mode
- E2E tests wait for `html[data-hydrated]` before interacting (SvelteKit dev hydration race)

### Adding a New Language

1. Create a new JSON file in `rememberall-frontend/src/lib/messages/` (e.g., `de.json`)
2. Mirror the structure from existing language files
3. Update the i18n configuration in `src/lib/i18n/index.ts`

### Environment Variables

**Frontend:**

| Variable | Default | Description |
|----------|---------|-------------|
| `BACKEND_URL` | `http://localhost:5000/api` | Backend API URL (internal) |
| `PUBLIC_PRESENCE_HEARTBEAT_MS` | `30000` | Edit-presence heartbeat interval (keep below the server timeout) |

**Backend:**

| Variable | Default | Description |
|----------|---------|-------------|
| `ASPNETCORE_URLS` | `http://+:5000` | Server binding URL |
| `ASPNETCORE_ENVIRONMENT` | `Production` | Environment mode |
| `DATABASE_PATH` | `/app/data` | SQLite database directory (a `app.db` file is created inside) |
| `ConnectionStrings__Default` | — | Optional full EF Core connection string override |
| `Presence__TimeoutSeconds` | `120` | Seconds without a heartbeat before a list editor is considered gone |
| `DataProtection__KeysPath` | `/app/keys` | Data Protection key directory |

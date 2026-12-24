# PlaceHub

PlaceHub is an AI-powered job application tracker that helps manage application statuses, recruitment updates, and placement analytics.

## Project structure

- `client/` — React, TypeScript, Vite, and Tailwind CSS frontend.
- `server/` — Express and TypeScript REST API with Prisma, PostgreSQL, and Redis configuration.
- `docker-compose.yml` — local PostgreSQL and Redis services.

## Local development

1. Start PostgreSQL and Redis with `docker compose up -d`.
2. Configure the server environment using `server/.env.example` as a reference. Set `DATABASE_URL` and `REDIS_URL` to match your local services.
3. In `server/`, install dependencies with `npm install` and run `npm run dev`.
4. In `client/`, install dependencies with `npm install` and run `npm run dev`.

The frontend is served at `http://localhost:5173`; the API is served at `http://localhost:5000` and exposes `GET /api/health`.

## Builds

- Client: run `npm run build` from `client/`.
- Server: run `npm run build` from `server/`.

See [AGENTS.MD](AGENTS.MD) for the project architecture, constraints, and development phases.

## Phase 2: Google authentication

The backend uses Google OAuth authorization code flow with PKCE (S256) and
a short-lived state cookie. Only identity scopes (openid, email, profile) are
requested. No Gmail permission or Google refresh token is stored. After verifying
the ID token and email, the backend creates or reuses a PostgreSQL user. It issues
an HS256 JWT containing the internal user ID, issuer, audience and expiration.
The session is stored in an HTTP-only, SameSite=Lax cookie, with Secure enabled
in production. The frontend uses credentialed Axios calls and TanStack Query.
Logout requires the trusted frontend Origin and clears the cookie.
An already-linked Google subject is required to reuse an account; an email
collision with another or unlinked identity is not automatically linked.

### Configure Google Cloud

1. Use your existing PlaceHub Google Cloud project and OAuth Web application.
2. Configure the consent screen and add your account as a test user if required.
3. Register the redirect URI exactly as:
   `http://localhost:5000/api/auth/google/callback`.
4. Keep both the frontend and backend URLs on localhost for browser cookie
   consistency. The frontend origin is `http://localhost:5173`.
5. Put the client ID and secret in your local server/.env (never in Git).
   Use GOOGLE_REDIRECT_URI; the older GOOGLE_CALLBACK_URL is accepted as a
   fallback. Generate a fresh JWT secret with
   `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`.
   Set JWT_EXPIRES_IN=1d. In local development use
   REDIS_URL=redis://127.0.0.1:6379.
6. Use the existing DATABASE_URL and migrations. Do not reset the database.
   If dependencies are missing, run npm ci in server and client, then
   npx prisma generate in server.

### Run and verify

From the project root run `docker compose up -d` and `docker compose ps`.
Run `docker compose exec redis redis-cli ping` (expected PONG).
Start server and client in separate terminals with `npm run dev`.
Open http://localhost:5173/login and perform Google sign-in. Inspect
http://localhost:5000/api/auth/me in the same browser after login.
Use Prisma Studio (`npx prisma studio` in server) to verify that logging in
twice with the same Google account produces exactly one user record.
Refresh the dashboard, sign out, then confirm the dashboard redirects to login
and /api/auth/me returns 401. Try cancelling Google sign-in and verify the
login page shows a helpful message. Never share screenshots of cookie values.

### API

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | /api/health | Health check |
| GET | /api/auth/google | Start OAuth with state and PKCE |
| GET | /api/auth/google/callback | Exchange code, validate identity, set session and redirect |
| GET | /api/auth/me | Protected profile; returns 401 without a valid session |
| POST | /api/auth/logout | Clear session cookie; requires the frontend Origin header |

### Automated checks

Run `npm test` in server to compile and run Node's built-in test suite.
It covers JWT checks, OAuth start/state/cancellation, PKCE, mocked user
create/reuse/conflict handling, protected API rejection, logout, and a successful callback/profile flow with mocked Google and database responses.
Run `npm run build` in client for the frontend build.
These checks do not contact Google or a real database. Real Google login,
PostgreSQL/Redis connectivity and browser cookie behavior remain manual checks.
Phase 3 is not started. The simple JWT cookie session does not revoke a copied
token server-side before its expiration; this is intentionally not a production
session management system.

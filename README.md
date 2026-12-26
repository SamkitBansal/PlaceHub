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
The simple JWT cookie session does not revoke a copied
token server-side before its expiration; this is intentionally not a production
session management system.

## Phase 3: Application management

The dashboard now displays a Kanban board with all eight statuses. Add an
application, select a card to view details and history, edit or delete the
application, or move it to any status by dragging the card or using its status
menu. Refreshing the page loads the persisted data. React Query caches are
scoped to the signed-in user and cleared on logout.

### API contract

All routes require the HTTP-only session cookie. Write requests must also
have an Origin header matching CLIENT_URL (normally supplied by the browser).
Errors return a message and a status code; validation errors also return
Zod issues. Create/list/detail/update/status return application data directly,
consistent with the existing API.

| Method | Endpoint | Controller, service and frontend API method |
| --- | --- | --- |
| POST | /api/applications | createApplication |
| GET | /api/applications | getApplications |
| GET | /api/applications/:id | getApplicationById |
| PATCH | /api/applications/:id | updateApplication |
| PATCH | /api/applications/:id/status | updateStatus |
| DELETE | /api/applications/:id | deleteApplication |

Create accepts company and role (required), location, jobUrl, notes,
appliedAt (ISO date or datetime), and status (defaults to APPLIED). The
server sets userId, source (MANUAL), IDs, and timestamps. Update accepts
only editable details, not status, userId or source. Use null to clear an
optional text field. Status mutation accepts only { "status": "INTERVIEW" }
or another allowed status. Application details include history, newest first;
creating an application records the initial status. Status changes and their
history insert run in one transaction. Repeating the current status is a no-op.
Ownership is checked in every database operation; a missing or foreign
application returns 404. A conflicting concurrent status update returns 409.
Deleting the application cascades to its history.

### Naming conventions (keep consistent in future phases)

- Server entity modules: singular entity name + layer:
  application.controller.ts, application.service.ts, application.routes.ts,
  application.validator.ts. Export Prisma as the named singleton `prisma`
  from server/src/config/db.ts.
- API resource paths: plural nouns (/api/applications), with /:id for
  details and /:id/status for the status mutation.
- Functions: camelCase verb + entity; use the exact six names in the
  API table. Do not introduce synonyms such as addJob or changeApplicationStatus.
- Client: api/client.ts (shared Axios instance), api/application.ts
  (application API functions), types/application.ts (domain types),
  components/ApplicationBoard.tsx, ApplicationDetails.tsx,
  ApplicationForm.tsx and Modal.tsx (PascalCase components).
  auth.ts remains the current-user API module.
- Database and API field names: company, role, location, jobUrl, notes,
  status, source, appliedAt, createdAt, updatedAt, userId and history.
  StatusHistory fields: applicationId, previousStatus, newStatus, changedAt.
- Canonical ApplicationStatus values: APPLIED, SHORTLISTED, ASSESSMENT,
  INTERVIEW, OFFER, ACCEPTED, REJECTED, WITHDRAWN. Prisma is the backend
  source of truth; update the frontend status array if the enum changes.
- No credentials or environment files belong in version control.
  The source-only archive intentionally omits .env, .git and node_modules.

### Local verification (Windows / VS Code)

Keep your existing local server/.env and .git history. Run the following
commands in the indicated directories, in separate terminals when running
the servers:

1. Root: `docker compose up -d`.
2. Server: `npm ci`, then `npx prisma generate`.
3. Server: `npx prisma migrate status`. The existing
   20261226174127_application_management migration is already in the
   uploaded project. If pending, review it and back up existing data before
   applying it: it drops the old description and jobLink columns.
   Do not use migrate reset or repeat an already-applied migration.
   If already applied, no migration is needed for this Phase 3 update.
4. Server: `npm test`, then `npm run dev`.
5. Client: `npm ci`, `npm run build`, then `npm run dev`.
6. Open http://localhost:5173 and sign in with Google.

Verify the full flow:
- Create an application (try company/role only and one with optional details).
- Refresh and confirm the application remains.
- Open the card, edit details and clear an optional value.
- Drag or select a new status; open the card to verify the previous and new
  statuses in the history. Repeat the current status and ensure no duplicate.
- Delete a disposable test application, then refresh.
- Sign out and verify protected requests and dashboard access are blocked.
- Sign in as another test account and confirm it cannot see the first
  account's applications. Requests using the other account's ID return 404.

Verification on the Phase 3 source: all 16 backend tests, the client production
build and lint pass. A separate browser smoke test against mocked API responses
passed create, drag/drop, status menu, history, edit, reload, mobile overflow,
delete and logout. These are not live PostgreSQL or Google OAuth tests. Verify
PostgreSQL, Redis and Google OAuth on your own machine.
Existing rows created before StatusHistory was introduced may not contain
historical entries; the system does not fabricate past transitions.

## Phase 4 — Gmail integration

Phase 4 adds a separate Gmail consent flow and a Gmail tab without changing the
Phase 3 APIs or status schema. Google login still requests identity-only scopes.
The existing `google-auth-library` and Node's built-in fetch/crypto avoid a new
dependency. No real Gmail messages are sent to another provider or to AI.

### Windows setup (existing working Phase 3 installation)

1. Back up your local database and working files. Extract the Phase 4 ZIP into a
   temporary directory and merge its PlaceHub contents into your existing project.
   Preserve your local `server/.env` and `.git`. Do not reset the database.
2. Open https://console.cloud.google.com/ and select your development project.
   Enable **Gmail API** under APIs & Services > Library. In Google Auth Platform,
   configure the OAuth consent screen; if the audience is External/Testing,
   add your Google account under test users. Add
   `https://www.googleapis.com/auth/gmail.readonly` to Data Access scopes.
3. Under Clients, edit the existing Web application OAuth client and add the
   exact authorized redirect URI `http://localhost:5000/api/gmail/callback`.
   Keep the existing Google login callback too. If you use a different server
   port, update both the URI in Google Cloud and your environment accordingly.
   For better separation, you may use a separate OAuth web client (optionally
   a separate Google Cloud project) for Gmail. Configure both optional
   GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in that case.
4. Generate an independent 32-byte encryption key in PowerShell:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Append the following to the existing `server/.env` (replace the placeholder):

   ```dotenv
   GMAIL_REDIRECT_URI=http://localhost:5000/api/gmail/callback
   GMAIL_TOKEN_KEY=YOUR_GENERATED_64_HEX_CHARACTERS
   ```

   Keep the key stable and private, separate from the JWT secret. Losing or
   changing it makes stored tokens unreadable. The application can still use
   Phase 3 without Gmail config. Never share the key, Google secret, tokens, or
   real emails in logs, screenshots, source archives, or Git.
5. From the root run `docker compose up -d`. From server:

   ```powershell
   npm ci
   npx prisma migrate status
   npx prisma migrate deploy
   npx prisma generate
   npm test
   npm run dev
   ```

   Only apply migrations after checking status. The new
   `20261227000000_gmail_integration` migration is additive (creates
   GmailConnection and Email, two foreign keys, indexes); it does not alter or
   drop any existing application data. The earlier Phase 3 migration had
   destructive column drops; if it is unexpectedly pending, stop and review it
   before running deploy. Never use migrate reset. If dependencies are already
   installed, npm ci is optional, since Phase 4 did not change dependencies.
6. In another terminal from root:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

   Open http://localhost:5173, log in, select **Gmail**, and click **Connect
   Gmail**. Choose the same Google account as your PlaceHub login. Approve the
   read-only scope. Click **Sync emails**, then **Continue sync** while batches
   remain. Open an email to read its plain-text content.

### Phase 4 API contract

All routes require the existing HTTP-only session cookie. POST and DELETE
also require the configured frontend Origin. Callback requires a signed
10-minute attempt cookie with state, PKCE verifier and matching user subject.

| Method | Path | Canonical controller/service/client name |
|---|---|---|
| POST | /api/gmail/connect | connectGmail |
| GET | /api/gmail/callback | handleGmailCallback |
| GET | /api/gmail/status | getGmailStatus |
| POST | /api/gmail/sync | syncEmails |
| GET | /api/gmail/emails?page=1 | getEmails |
| DELETE | /api/gmail/disconnect | disconnectGmail |

Additional service names: refreshAccessToken, fetchEmails, parseEmail,
filterEmails. Backend files: config/google.ts, gmail.controller.ts,
gmail.routes.ts, gmail.service.ts, email.service.ts, utils/encryption.ts.
Client: api/gmail.ts, types/email.ts, GmailConnect.tsx, EmailList.tsx.
Database models: GmailConnection (one per user), Email (unique userId +
gmailMessageId). Email stores sender, subject, snippet, bounded plain-text
body, receivedAt, gmailMessageId and gmailThreadId. Existing Application
and StatusHistory remain unchanged.

### Behavior and limits

- Gmail OAuth requires the same verified Google subject as login, explicit
  read-only authorization and an offline refresh token. Tokens never reach
  the client. AES-256-GCM encrypts both access and refresh tokens with separate
  random IVs and authenticated user/field context. Token refresh persists
  encrypted replacement tokens; revoked/expired grants prompt reconnect.
- Query recent 90-day recruitment candidates, 25 per request. Page tokens
  and fixed query checkpoint let the user continue across pages. Completing
  a scan resets the checkpoint so the next sync starts a fresh 90-day scan.
  Deleted messages between list/get are skipped. Known messages are not
  fetched again; a PostgreSQL unique index also prevents duplicates. Imported
  messages and the next checkpoint are written in one transaction.
- Manual sync runs in the API process (one per user per process) and fetches
  details sequentially; slow provider responses may take time. No background
  worker, multi-instance distributed lock, or push/incremental Gmail history
  synchronization yet. These belong to Phase 6.
- Keyword filtering may miss genuine recruitment emails or import unrelated
  messages. Plain-text MIME content is capped at 20,000 characters, with
  snippet fallback for HTML-only messages; attachments are not imported,
  raw HTML is not rendered, and no links are opened automatically. No AI or
  automatic application updates until Phase 5. Mail data is stored as local
  PostgreSQL text; secure the database and backups (tokens are encrypted).
- Disconnect explicitly revokes the Google grant first, then deletes the
  local connection and imported messages via cascade. Gmail mailbox and
  manual applications are not changed. If revocation fails transiently,
  local data is retained and retry is offered. Google revocation may also
  remove other grants associated with the same project/client; login may
  need reauthorization later, but existing PlaceHub session is unaffected.
- Google external apps in Testing that request Gmail generally receive
  refresh tokens that expire after seven days. Reconnect when required.
  gmail.readonly is a restricted scope; local testing with listed test users
  is not equivalent to approval for public use. Before public deployment,
  review Google OAuth verification, user data policy, privacy/data retention
  requirements, and possible security assessment. See official references:
  https://developers.google.com/identity/protocols/oauth2/web-server
  https://developers.google.com/identity/protocols/oauth2
  https://developers.google.com/workspace/gmail/api/auth/scopes
  https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification

### Verification

Phase 4 backend tests: 24 total (16 existing, 8 new) against mocked Google
and Prisma; frontend production build and lint pass. Prisma schema validation
and schema-diff comparison pass. No real Gmail account, PostgreSQL migration
execution, or real Google consent was exercised in this environment. The
mock transaction does not establish actual PostgreSQL atomicity. Run locally:

- Login and verify existing Phase 3 board still works.
- Try cancelling Gmail consent and connecting with the wrong Google account.
- Connect the correct account, sync, continue, then sync again to verify
  deduplication. Inspect the Gmail tab and open a message.
- Sign out and sign in with a second test account; it must not see the first
  user's email data.
- Revoke Google access externally and sync (reconnect should be required).
- Disconnect with explicit confirmation and verify imported emails disappear
  without changing your manual applications.

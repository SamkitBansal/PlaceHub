# PlaceHub campus edition

**[Read the upgrade and backup instructions first](CAMPUS.md)**. The five-stage campus board and company-level email matching supersede the earlier phase notes below.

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

## Phase 5 — Local AI extraction and application tracking

Phase 5 processes previously synchronized recruitment emails and creates or
updates applications, status history and recruitment events. Gmail sync remains
a separate operation; periodic jobs and a worker are Phase 6. No API keys,
cloud AI provider or new npm dependencies are required.

### Windows setup (existing Phase 4 project)

1. Stop the dev servers. Extract the Phase 5 archive to a temporary directory
   and merge its PlaceHub contents into the existing project. Preserve
   .git, server/.env, GMAIL_TOKEN_KEY and existing credentials/data.
2. Install Ollama for Windows from https://ollama.com/download/windows if it
   is not already installed. Enable local-only mode before processing private
   emails: run `setx OLLAMA_NO_CLOUD 1`, completely quit Ollama from the system
   tray and restart it. Alternatively set `"disable_ollama_cloud": true` in
   ~/.ollama/server.json (merge with existing config). Keep Ollama bound to
   127.0.0.1, never expose its API to the Internet.
3. Open a new PowerShell terminal and download a local model:

   ```powershell
   ollama pull qwen2.5:7b
   ollama list
   Invoke-RestMethod http://127.0.0.1:11434/api/tags
   ```

   If Ollama is not running, start it from the Windows app or run
   `ollama serve` in a separate terminal. If port 11434 is already in use
   by Ollama, do not start a second instance. For lower memory requirements,
   pull qwen2.5:3b instead and configure that exact model below.
4. Append to the existing server/.env:

   ```dotenv
   AI_ENABLED=true
   OLLAMA_MODEL=qwen2.5:7b
   ```

   Only qwen2.5:7b and qwen2.5:3b are allowed, using the fixed loopback
   /api/chat endpoint with redirects disabled. The server sends email text
   and receive timestamp, never OAuth tokens, user credentials, attachments,
   or application database data. Disable Ollama cloud features as above;
   do not substitute a cloud model or expose Ollama publicly.
5. Start PostgreSQL and Redis from the project root, then server:

   ```powershell
   docker compose up -d
   cd server
   npx prisma migrate status
   npx prisma migrate deploy
   npx prisma generate
   npm test
   npm run dev
   ```

   Check migration status before deploy. If only
   20261227010000_ai_extraction is pending, deploy it; it is additive.
   If earlier migrations are unexpectedly pending, review them first.
   Backup existing data and never run migrate reset. Existing Phase 4 emails
   become PENDING, application chronology is backfilled lazily from its most
   recent status history (or creation timestamp). npm ci is optional if
   existing dependencies are installed.
6. From another terminal at project root:

   ```powershell
   cd client
   npm run dev
   ```

   Open http://localhost:5173 and log in. On Gmail, sync some emails (or use
   already imported ones). Click **Analyze & apply** on one email or
   **Process next 3 pending**. The latter processes oldest pending first.
   Check status labels and expand the email to inspect model facts and
   evidence. Check Applications, status history, and Upcoming recruitment
   events. Review all AI results against the source email.

### Phase 5 naming and API contract

All routes use the existing cookie-authenticated session and POST requests
require the trusted frontend Origin. Application and Gmail routes are unchanged.

| Method | Route | Function |
|---|---|---|
| GET | /api/extraction/status | getAIStatus |
| POST | /api/extraction/emails/:id/process | processEmail |
| POST | /api/extraction/process | processEmails |
| GET | /api/extraction/events | getEvents |

Backend: config/ai.ts, ai.service.ts (extractEmail, sourceText),
extraction.service.ts (processEmail, processEmails, applyExtraction,
matchApplication, validateStatus, validateEvents, parseEventDate, getEvents),
extraction.validator.ts (extractionSchema), extraction.controller.ts,
extraction.routes.ts. Frontend: api/extraction.ts, EventList.tsx, utils/event.ts.
Existing email and application modules are extended without renaming them.

Schema: Event (applicationId, emailId, type, startsAt, dateOnly);
EmailProcessingStatus (PENDING, PROCESSED, REVIEW_REQUIRED, IGNORED);
EventType (ASSESSMENT, INTERVIEW, DEADLINE).
Email.processingStatus/extraction/processingMessage/processedAt/applicationId,
Application.lastStatusAt. Email and event FK relations retain ownership through
Application or GmailConnection. Events are unique by application, type, instant and date-only flag.
Existing manual application data is preserved. Deleting an application deletes
its events; disconnecting Gmail removes imported email bodies/extractions but
retains already-created applications and derived event dates (source email
references become null). Deleting a linked application does not reprocess
an email marked PROCESSED.

### Design decisions and limitations

- The local Ollama request uses a JSON schema generated by Zod, deterministic
  temperature and a 120-second timeout, followed by strict Zod parsing.
  Untrusted email content is isolated as data; the model cannot invoke tools,
  URLs or database operations. Verbatim evidence and conservative status
  keywords are checked again server-side. These checks reduce hallucinations
  but cannot prove semantic accuracy or eliminate email prompt injection.
  The application never sends emails or changes the Gmail mailbox.
- A clear literal company + role + status is required. Case and whitespace
  normalized exact matches only. One exact match updates; a new company
  creates one application; an existing company with no exact role or multiple
  exact matches is REVIEW_REQUIRED. Create/correct the intended application
  manually and retry if needed. Different company spellings can still result
  in duplicates; no fuzzy matching or multi-role inference.
- No older email, backwards progression, or change from a terminal status
  automatically overwrites the current status. A newer same-status message
  advances lastStatusAt without creating duplicate history. Manual updates
  retain their timestamp. New applications use receivedAt as an estimated
  application date, explicitly noted in the application; edit it if necessary.
- Explicit ISO dates/time with offsets and written English month/year dates
  are supported; date-only values remain date-only. Date phrases must be
  quoted verbatim and include event context. Relative dates, missing year,
  ambiguous timezone abbreviations (including IST), cancelled or rescheduled
  events and unsupported formats are skipped. Existing events are not
  automatically rescheduled/cancelled. Verify dates; unsupported dates can be
  recorded in application notes manually. Upcoming events are limited to 50.
- Each email is processed once on success; review/ignored emails can be
  retried. A serializable transaction writes the status, history, unique
  events and email processing state together; conflicts retry without a
  second model call. Processing is serialized per user per server process.
  Batch requests handle up to three pending emails; completed messages persist
  if a later model request fails. Invalid AI JSON or unavailable Ollama
  leaves the email pending/retryable; no AI result is applied. Multiple API
  instances, job queues and retry progress are Phase 6.
- Gmail disconnect removes raw mail and extraction JSON. Existing applications
  and events are retained intentionally; remove them separately if desired.
  Protect database/backups. Phase 5 uses only local AI and is not a public
  deployment compliance solution.

Official Ollama references:
https://docs.ollama.com/capabilities/structured-outputs
https://docs.ollama.com/faq
https://ollama.com/library/qwen2.5

### Verification

All 34 automated backend tests (24 previous + 10 Phase 5), frontend production
build/lint, and Prisma schema validation passed in the development environment.
The tests exercise the real Express routes and extraction rules using mocked
Ollama and Prisma; they do not verify actual PostgreSQL transactions, local
model quality, Google OAuth, or live browser interactions. No private mail
was accessed. Verify locally with a known email for a distinct company and
role, reprocess it, then test a later status, a duplicate, an old email, an
ambiguous role, and an explicit event date. Manually edit the Kanban status
and verify older email cannot reverse it. Verify data isolation on a second
account. Stop Ollama briefly to verify retryable errors.

## Phase 7: Dashboard and analytics (Phase 6 postponed)

Phase 7 builds directly on Phase 5. The **Overview** tab is the default page
after signing in. The existing Applications and Gmail tabs remain available,
and Gmail authorization still returns to the Gmail tab. Sync and AI processing
are manual; no BullMQ, worker, scheduled tasks or automatic retries have been
added.

### Upgrade your existing Phase 5 project (Windows / PowerShell)

1. Stop the frontend and backend (Ctrl+C), and commit/backup your current
   source and database. Extract the source-only Phase 7 archive into a
   separate folder. Merge the changed files listed below into your existing
   PlaceHub directory. Keep your existing server/.env, any client/.env, and
   local AI prompt changes (server/src/services/ai.service.ts is unchanged
   from the original Phase 5 archive). Do not overwrite customized files
   without reviewing the differences.
2. From your existing project root, start the services and backend:

   ```powershell
   docker compose up -d
   cd server
   npx prisma migrate status
   npm run dev
   ```

   Phase 7 does not change the database schema. If Phase 5 migrations are
   already applied, no new migration is needed. If dependencies are absent,
   run `npm ci` and `npx prisma generate` inside server. If Phase 5 migrations
   are still pending, review and deploy them according to the Phase 5
   instructions above. Never reset the database. Keep the existing Docker
   volumes, OAuth credentials, JWT secret and token encryption key.
3. In another PowerShell terminal at the project root:

   ```powershell
   cd client
   npm ci
   npm run dev
   ```

   The updated client package-lock includes Recharts. Open
   http://localhost:5173, sign in, and select Overview. No new configuration
   variables, Google permissions, AI model or external API are needed for
   analytics. Ollama is only needed when manually analyzing recruitment emails.

### Analytics and dashboard behavior

- Total applications, currently active applications, unique interview and
  offer recipients, accepted applications and upcoming dates.
- Current status donut displays all eight mutually exclusive statuses.
- Recruitment funnel counts each application at most once per historical
  milestone using both current status and StatusHistory previous/new values.
  Acceptance implies an offer; no other skipped stages are inferred. Counts
  need not decrease monotonically because applications can skip stages.
  Interview/offer rate = unique recipients / tracked applications;
  acceptance rate = unique accepted applications / offer recipients.
  A missing denominator is returned as null and shown as a dash.
- Filter by applied date (all time, last 7, 30 or 90 UTC calendar days, including
  today) and source (all/manual/Gmail). These filters select a cohort of
  applications, not history transition dates or event dates. All associated
  recorded history is counted for that cohort.
- Monthly trend shows the most recent 12 calendar months for All time (summary
  still includes all recorded applications); 7/30-day views show daily bars,
  and the 90-day view uses contiguous seven-day intervals with a partial final
  bucket. Missing periods show zero. Manual and Gmail sources are separate.
  An accessible chart-data table is available. Gmail-derived applied dates
  may be estimated from the received time; edit these if needed.
- Company grouping trims and collapses whitespace and ignores case (with
  Unicode normalization); it does not fuzzy-match different names. Ten
  companies with the most applications are listed.
- Upcoming dates include assessment, interview and deadline events for
  active applications only. Date-only events remain upcoming throughout
  their UTC date; timed events are compared to the current instant. Six
  upcoming dates and eight recent recorded status changes are shown, with
  links to the existing application detail modal. Review AI-extracted dates
  because Phase 5 cannot reliably detect reschedules or cancellations.
- Applications tab search supports company, role and location; source and
  current status can also be filtered. Clear filters to see the full board.
  The original create/edit/delete, drag-and-drop and status menu remain.

### Phase 7 API and naming

| Method | Endpoint | Function |
| --- | --- | --- |
| GET | /api/analytics | getAnalytics |

Example: `GET /api/analytics?range=30&source=GMAIL`. Default filters are
`range=all&source=ALL`. A valid session cookie is required; user IDs are
never accepted from the query string. Unknown or invalid filters return 400.
The response includes summary, statusDistribution, sourceDistribution, funnel,
trend, companyStats, upcoming, upcomingCount, activity, filters and generatedAt.

The service queries existing Prisma Application, StatusHistory and Event
records scoped to the authenticated user in a repeatable-read transaction.
Only analytics fields are selected; no raw email bodies, OAuth tokens or model
requests are used. For the expected personal portfolio workload, the application
cohort is aggregated in memory; very large account histories may eventually
require SQL aggregation and additional indexes. Dashboard queries refresh after
manual application changes and AI processing, and user-scoped cached data is
removed at sign-out.

### Changed files from the original Phase 5 archive

New:
- server/src/services/analytics.service.ts
- server/src/controllers/analytics.controller.ts
- server/src/routes/analytics.routes.ts
- server/src/validators/analytics.validator.ts
- server/test/analytics.test.cjs
- client/src/api/analytics.ts
- client/src/types/analytics.ts
- client/src/components/AnalyticsDashboard.tsx
- client/src/components/AnalyticsCharts.tsx

Updated:
- server/src/app.ts (route registration)
- client/src/App.tsx (Overview navigation and logout cache cleanup)
- client/src/components/ApplicationBoard.tsx (filters and invalidation)
- client/src/components/ApplicationDetails.tsx (invalidation)
- client/src/components/EmailList.tsx (invalidation)
- client/package.json and client/package-lock.json (Recharts)
- README.md and AGENTS.MD (instructions and canonical naming)

### Verification

In server, run `npm test` (44 tests including the 10 new analytics tests).
In client, run `npm run build` and `npm run lint`. These passed in the
development environment. Prisma schema validation also passed. A headless
Chromium smoke check with mocked endpoints covered charts, date/source filters,
application details, a 390px mobile viewport, retry, board filters, Gmail tab
and sign-out. The frontend production build reports a non-fatal bundle-size
warning after adding the charts. Backend tests use mock Prisma
and Google/Ollama responses rather than live services. The actual PostgreSQL
snapshot transaction, Gmail authorization and local Ollama accuracy still
need verification on your machine.

Try creating an application, changing its status to Interview and Offer, then
Rejected. The overview should still count its historical milestones while its
current status is Rejected. Test changing source/date filters, clearing board
filters, and opening details from an event or activity entry. Switch between
two accounts to verify data isolation. No real Gmail or private data was
accessed while developing Phase 7.

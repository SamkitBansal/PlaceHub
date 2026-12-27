# PlaceHub

PlaceHub is a campus placement tracker that turns recruitment emails into a company-by-company hiring history. A student can start with an open registration, track several assessment and interview rounds, and review the original messages behind each update.

The board works with manual entries. Connecting Gmail and enabling local AI are optional.

## Project Demonstration

Watch the demonstration of PlaceHub using sample recruitment data.

[![PlaceHub Demo](docs/images/demo-thumbnail.png)](https://drive.google.com/file/d/1CFYFGJIBjAh6JXnQ01Az3IFXUY3VGFWS/view?usp=sharing)

Click the thumbnail to watch the demonstration video.

## How it works

- **Applications** uses one card per company per user. Move cards between **Available**, **Assessment**, **Interview**, **Accepted** and **Rejected**. Skip stages or record additional rounds without creating another card. Each card shows its history, linked messages and recruitment dates.
- **Gmail** imports recruitment candidates with read-only permission. Analyze a message individually or process up to three pending messages at a time. Link a message manually when the company or stage is uncertain.
- **Overview** shows current statuses, historical milestones, application trends, upcoming dates and recent activity. Filter by source or tracking date. Repeat rounds count once per company for each milestone.

For example, a placement office circular announcing that registrations are open can create an **Available** card even without a job title. A later online test invitation moves the same company to **Assessment**. A second test can add a history entry while the card stays in that column.

## Architecture

```mermaid
flowchart LR
    UI[React client] --> API[Express API]
    API --> DB[(PostgreSQL via Prisma)]
    API --> Redis[(Redis)]
    API --> Google[Google OAuth and Gmail API]
    API --> Local[Local Ollama model]
```

| Layer | Technologies |
| --- | --- |
| Frontend | React, TypeScript, Vite, Tailwind CSS, TanStack Query, Recharts |
| Backend | Node.js, Express, TypeScript, Zod |
| Data | PostgreSQL 16, Prisma ORM, Redis 7 |
| Authentication | Google OAuth with PKCE, JWT session in an HTTP-only cookie |
| Extraction | Qwen2.5 via local Ollama, campus recruitment rules and evidence checks |
| Development | Docker Compose for PostgreSQL and Redis, Node.js test runner |

The API connects to PostgreSQL and checks Redis at startup. The client and API run as separate local processes. Users trigger Gmail sync and extraction manually. There is no scheduled sync or background worker.

### From email to company card

1. Search the previous 90 days of Gmail in pages of up to 25 candidates. Skip previously imported Gmail message IDs and filter the extracted text.
2. Send the selected email to the local model for structured extraction. Validate the output schema, compare evidence with the message and apply campus-specific rules.
3. Match the company within the signed-in account. Capitalization and repeated spaces are normalized. Multiple roles at the same company share a card.
4. Save the linked email, stage history and verified events in a transaction. Older messages cannot automatically reverse a newer stage. Ambiguous messages may need review.

## Extraction benchmark

The benchmark compares three approaches on **105 synthetic English emails** across seven labels. The table summarizes all 105 examples, including the development split.

| Metric | Rules | Qwen2.5-7B | Hybrid |
| --- | ---: | ---: | ---: |
| Classification accuracy | 75.2% | 71.4% | **81.0%** |
| Macro F1 | 78.1% | 73.1% | **82.7%** |
| Company extraction accuracy | 86.4% | 71.6% | **95.5%** |
| Event extraction F1 | 0.0% | 30.5% | **88.9%** |
| Accuracy on the 35-case test split | 65.7% | **80.0%** | 74.3% |

The hybrid approach classified 85 of 105 examples correctly overall. The model alone led on the smaller test split. The local import filter passed 69 of 90 relevant examples. After filtering, the hybrid pipeline identified both the right stage and company for 47 of 75 actionable examples.

[Full evaluation, confusion matrices and limitations](docs/evaluation.md) · [Synthetic dataset](server/evaluation/cases.json) · [Benchmark runner](server/evaluation/README.md)

## Run locally

These steps use PowerShell from the repository root. Use Node.js 24 with npm, Docker Desktop with Compose, and a Google OAuth web client. Ollama is needed only for local model features.

**Upgrading an existing installation?** Keep the existing environment files, encryption key and Docker volumes. Read the [campus migration and backup guide](CAMPUS.md) before deploying migrations. The campus migration merges duplicate company cards and converts older stage names.

### 1. Start PostgreSQL and Redis

```powershell
docker compose up -d
docker compose ps
docker compose exec redis redis-cli ping
```

Redis should return `PONG`. The [Compose file](docker-compose.yml) binds PostgreSQL and Redis to local ports 5432 and 6379. Its database credentials are local development defaults.

### 2. Configure Google sign-in

Create a Google Cloud OAuth client of type **Web application**. Configure the consent screen and add your account as a test user if the app is in testing. Register the exact sign-in redirect URI. For Gmail integration, also enable the Gmail API and register the second URI.

| Purpose | Redirect URI |
| --- | --- |
| Google sign-in | `http://localhost:5000/api/auth/google/callback` |
| Optional Gmail connection | `http://localhost:5000/api/gmail/callback` |

### 3. Configure the server

For a fresh checkout, create the environment file and install dependencies.

```powershell
Set-Location server
if (!(Test-Path .env)) { Copy-Item .env.example .env }
npm ci
```

Edit `server/.env` using [the template](server/.env.example). Keep the default port, client URL and redirect URIs for local development. Replace the placeholders below.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `postgresql://admin:<POSTGRES_PASSWORD>@127.0.0.1:5432/placementhub?schema=public` using the password from your Compose configuration |
| `REDIS_URL` | `redis://127.0.0.1:6379` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Credentials for the OAuth web client |
| `JWT_SECRET` | A fresh random secret of at least 32 characters |
| `GMAIL_TOKEN_KEY` | For Gmail, a separate 32-byte key encoded as 64 hexadecimal characters |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET` | Leave both blank to reuse the sign-in client, or provide both for a separate Gmail client |
| `AI_ENABLED` | Start with `false`. Set to `true` to enable local extraction |
| `OLLAMA_MODEL` | `qwen2.5:7b` or `qwen2.5:3b` |

Generate two independent values for a new installation. Use the first for the JWT secret and the second for the Gmail key. Keep these values private and retain the same Gmail key across restarts.

```powershell
node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

### 4. Start the API and client

In the server terminal, apply the checked-in migrations on a fresh database and start the API.

```powershell
npx prisma migrate deploy
npx prisma generate
npm run dev
```

Check [API health](http://localhost:5000/api/health). Open a second PowerShell terminal at the repository root.

```powershell
Set-Location client
npm ci
npm run dev
```

Open [PlaceHub](http://localhost:5173), sign in and add a company under **Applications**. Use `localhost` consistently for the browser and OAuth callbacks. The client defaults to `http://localhost:5000/api`. Override `VITE_API_URL` only if your API address differs.

### 5. Enable Gmail and local AI (optional)

In a separate terminal, install the model selected in the environment file and verify that Ollama is reachable.

```powershell
ollama pull qwen2.5:7b
ollama list
curl.exe http://127.0.0.1:11434/api/tags
```

If the endpoint already responds, the service is running. Set `AI_ENABLED=true` and restart the API after changing the environment file.

Open **Gmail → Connect Gmail** and authorize the same account used for sign-in. Choose **Sync emails**, then **Continue sync** when available. Use **Analyze & apply** or **Process next 3 pending**. Check the resulting company card and verify extracted deadlines against the original message.

## Testing and reproduction

Run these commands from `server/` after generating the Prisma client. The automated suite uses isolated fixtures and mocked integrations. The full benchmark makes real requests to the selected local model.

```powershell
npm test
npm run build
node evaluation/run.cjs --mode rules
node evaluation/run.cjs --mode all --limit 3
node evaluation/run.cjs --mode all
```

Each evaluation creates a timestamped folder under `server/evaluation/reports/` containing `report.md` and `results.json`. The three-case command is a smoke test. Use the full run to compare methods.

From `client/`, run the frontend checks.

```powershell
npm run lint
npm run build
```

## API overview

The base URL is `http://localhost:5000/api`. Private routes require a session cookie. Browser writes must originate from the configured client URL.

| Area | Endpoints relative to the base URL |
| --- | --- |
| Health | `GET /health` |
| Sign-in | `GET /auth/google`, `GET /auth/google/callback`, `GET /auth/me`, `POST /auth/logout` |
| Companies | `GET` and `POST /applications`, `GET`, `PATCH` and `DELETE /applications/:id`, `PATCH /applications/:id/status` |
| Gmail | `POST /gmail/connect`, `GET /gmail/callback`, `GET /gmail/status`, `POST /gmail/sync`, `GET /gmail/emails`, `DELETE /gmail/disconnect` |
| Extraction | `GET /extraction/status`, `POST /extraction/process`, `POST /extraction/emails/:id/process`, `POST /extraction/emails/:id/link`, `GET /extraction/events` |
| Analytics | `GET /analytics?range=30&source=GMAIL`. Ranges are `all`, `7`, `30` or `90`. Sources are `ALL`, `MANUAL` or `GMAIL`. |

## Privacy and known limitations

- Google sign-in and Gmail consent are separate. Gmail access is read-only. OAuth tokens are encrypted with AES-256-GCM. Imported email text is stored in PostgreSQL, so protect the database and backups as well as the keys.
- Disconnecting Gmail removes imported messages from PlaceHub. Existing company cards and extracted events remain. It does not delete mail from Gmail.
- Attachments are excluded. Shortlists stored only in a PDF or spreadsheet require manual verification. Long emails may be truncated, and different company aliases may need correction.
- **Available** reflects the recorded notice. PlaceHub does not check the employer's portal for live availability. Confirm eligibility, cancellations and deadlines before acting.
- Keep environment files, database dumps, private datasets and raw inbox exports out of version control.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| API exits on startup | Verify `docker compose ps`, both connection URLs and all required OAuth and JWT settings. |
| Google redirect mismatch | Compare the exact protocol, hostname, port and callback path with the registered redirect URI. |
| Gmail connection disabled | Check the Gmail callback and 64-character hex key, then restart the API. |
| Important email missing | Finish sync pagination and check the 90-day search window. The search or local filter may have excluded it. Add a card manually if needed. |
| Message needs review | Expand it in Gmail, link the intended company and update the stage manually if necessary. |
| Model unavailable | Check `ollama list`, the configured model, `AI_ENABLED` and the local endpoint on port 11434. |

Stop the API and frontend with Ctrl+C in their terminals. Run `docker compose stop` at the repository root to stop the local services while keeping their data.

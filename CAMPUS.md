# PlaceHub campus upgrade

Use this guide for the current version. Older phase descriptions are historical.

## Windows upgrade from your uploaded version

1. Stop both Node processes and Prisma Studio. Extract separately. Save a copy of your current project and keep server/.env, any client/.env, credentials and Docker volume configuration private. Merge the supplied source into the existing project root, keeping the same Docker Compose project name. No new dependency or key is required. The server logic, tests, schema, migration and client must be upgraded together.
2. Review the conversion below. From the existing PlaceHub directory, start Docker and back up the database. These commands use the original Compose service and database names.

```powershell
docker compose up -d
docker compose exec -T postgres pg_dump -U admin -d placementhub -Fc -f /tmp/before-campus.dump
docker compose exec -T postgres pg_restore -l /tmp/before-campus.dump
docker compose cp postgres:/tmp/before-campus.dump ../before-campus.dump
```

Keep the backup outside the repository. Confirm it contains the expected tables. If DATABASE_URL points elsewhere, back up that database instead. Do not reset Prisma or delete volumes.

3. Run the following in the same terminal. If server dependencies are missing, run npm ci inside server first.

```powershell
Set-Location server
npx prisma migrate status
```

On the uploaded version only 20261228000000_campus should be pending. Review any unexpected migrations or drift first. Once you accept the conversion, run

```powershell
npx prisma migrate deploy
npx prisma generate
npm test
npm run dev
```

4. Open a second terminal at the same project root. If necessary, run npm ci inside client first.

```powershell
Set-Location client
npm run dev
```

Go to http://localhost:5173 and open Gmail. Keep AI_ENABLED=true and the existing Ollama model running for analysis. Press Sync Gmail and continue through the pages to rescan the last 90 days. Known Gmail message IDs are skipped. Use Process next 3 pending repeatedly, or open an individual email and retry it. There is no automatic worker.

## Data conversion

- Exactly one card per user and company, ignoring case and extra spaces. Separate job titles and hiring seasons at the same name share a card. The most recent status timestamp wins, falling back to updatedAt. Earlier card details are saved as JSON in Notes. History, messages and events move to the surviving card. Identical event dates of the same type and precision collapse.
- APPLIED and SHORTLISTED map to AVAILABLE, OFFER to ACCEPTED, WITHDRAWN to REJECTED. These are approximations. Check converted cards, especially withdrawals and expired postings. Original transition names are retained as history labels. Converted stages affect analytics. Dates refer to tracking dates. Rates count a company once per milestone.
- The upgrade returns unlinked IGNORED and REVIEW_REQUIRED messages to PENDING, clearing their old extraction results. It keeps the stored message text and resets Gmail scan pagination. Existing processed mail stays linked. To roll back, restore your backup into a separate database and use the previous code.
- The unique company index uses a SQL expression. Keep it when creating future migrations.

## Using the board

Available covers hiring notices and initial application acknowledgements. Assessment includes online tests. Interview includes technical and HR rounds. Accepted means final selection or an offer. Rejected means an unsuccessful result. Change the status menu to skip or revisit any stage. Record another round adds a history entry while keeping the current stage. Explicit numbered rounds and named interview types can be recorded from emails. Ordinary reminders with the same round label do not add another transition.

Click a card to see linked messages, newest first. Expand a subject to read its stored plain text. Text is bounded at import, HTML-only messages use text extraction, attachments are excluded. Previously stored snippets cannot recover missing content automatically. Disconnecting Gmail deletes imported mail, including the copies visible through cards. Application history stays.

The campus rules check the subject and message alongside local model output. A role is optional. Ambiguous notices and group lists require review. For an unresolved email, add a company on Applications if missing, expand the Gmail message and choose that company under Link email. This finalizes the link without changing the stage. Adjust the stage manually if necessary. A single message links to one card. Thread matches without a confirmed company require review. Aliases, forwarded text, missing deadlines and nonstandard wording can still lead to misses or wrong matches. Check eligibility and deadlines in the original email. Available is not a live check of the hiring portal.

Test locally with an opening, two distinct assessment rounds, an interview, and a reminder. Check the linked count, open each message, and confirm another account cannot view your company data.

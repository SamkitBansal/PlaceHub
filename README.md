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

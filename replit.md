# [Project name]

_Replace the heading above with the project's name, and this line with one sentence describing what this app does for users._

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- Required env: `DATABASE_URL` — Replit Postgres connection string
- Required env: `NEON_DATABASE_URL` — Neon Postgres connection string (source of truth for daily sync)
- Optional env: `SYNC_CRON_SCHEDULE` — cron expression for sync schedule (default: `0 0 * * *` = midnight UTC)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/lib/sync.ts` — sync service (pg_dump → psql, status state)
- `artifacts/api-server/src/routes/sync.ts` — `GET /api/sync/status`, `POST /api/sync/trigger`
- `lib/db/src/schema/index.ts` — Drizzle schema source of truth

## Architecture decisions

- Daily sync uses `pg_dump --clean --if-exists | psql` via child_process — full schema+data replace, no table-level filtering
- Sync state is held in-process memory (`syncStatus` object) — simple and sufficient for single-instance deployments
- `SYNC_CRON_SCHEDULE` env var overrides the default midnight UTC schedule without a code change
- Missing `NEON_DATABASE_URL` logs a startup warning but does not crash the server

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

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
- Optional env: `BIDIRECTIONAL_TABLES` — JSON array of tables to sync in both directions (see below)

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/api-server/src/lib/sync.ts` — sync service (pg_dump → psql, status state, bidir orchestration)
- `artifacts/api-server/src/lib/bidir-sync.ts` — bidirectional upsert engine (config parsing, schema validation, row-level sync)
- `artifacts/api-server/src/routes/sync.ts` — `GET /api/sync/status`, `POST /api/sync/trigger`
- `lib/db/src/schema/index.ts` — Drizzle schema source of truth

## Architecture decisions

- Daily sync uses `pg_dump --clean --if-exists | psql` via child_process — full schema+data replace for one-way tables
- Bidirectional tables are excluded from `pg_dump` via `--exclude-table` and synced separately via row-level upserts
- Bidirectional upsert uses `INSERT … ON CONFLICT DO UPDATE WHERE EXCLUDED.updated_at > table.updated_at` — last-write-wins, no merge
- Tables missing a primary key or `updated_at` column are skipped with a warning — they cannot be safely synced bidirectionally
- Bidirectional sync failures per table are isolated — one table failing does not abort others or the overall sync
- Sync state is held in-process memory (`syncStatus` object) — simple and sufficient for single-instance deployments
- `SYNC_CRON_SCHEDULE` env var overrides the default midnight UTC schedule without a code change
- Missing `NEON_DATABASE_URL` logs a startup warning but does not crash the server

## BIDIRECTIONAL_TABLES format

Set `BIDIRECTIONAL_TABLES` to a JSON array. Each entry is a table name with an optional `fields` list:

```json
[
  { "table": "settings" },
  { "table": "users", "fields": ["name", "email", "updated_at"] }
]
```

- Omitting `fields` syncs all columns in both directions.
- `fields` entries that don't exist in the table are silently ignored.
- Primary key columns and `updated_at` are always included regardless of `fields`.
- **Requirement:** each bidirectional table must have a primary key and an `updated_at` timestamp column. Tables missing either will be skipped with a log warning.
- Deletions are **not** propagated — rows are only upserted, never deleted across databases.

## Product

_Describe the high-level user-facing capabilities of this app once they exist._

## User preferences

_Populate as you build — explicit user instructions worth remembering across sessions._

## Gotchas

_Populate as you build — sharp edges, "always run X before Y" rules._

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details

import pg from "pg";
import { logger } from "./logger";

export interface BidirTableConfig {
  table: string;
  fields?: string[];
}

export interface BidirTableResult {
  table: string;
  rowsPushedToNeon: number;
  rowsPulledFromNeon: number;
  error?: string;
}

export function parseBidirConfig(raw: string | undefined): BidirTableConfig[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("BIDIRECTIONAL_TABLES is not valid JSON");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("BIDIRECTIONAL_TABLES must be a JSON array");
  }
  return parsed.map((entry, i) => {
    if (
      typeof entry !== "object" ||
      entry === null ||
      typeof (entry as Record<string, unknown>)["table"] !== "string"
    ) {
      throw new Error(
        `BIDIRECTIONAL_TABLES[${i}] must be an object with a "table" string field`,
      );
    }
    const e = entry as Record<string, unknown>;
    return {
      table: e["table"] as string,
      fields:
        Array.isArray(e["fields"])
          ? (e["fields"] as string[]).filter((f) => typeof f === "string")
          : undefined,
    };
  });
}

interface TableMeta {
  primaryKeys: string[];
  hasUpdatedAt: boolean;
  allColumns: string[];
}

async function getTableMeta(
  client: pg.PoolClient,
  table: string,
): Promise<TableMeta> {
  const [colRes, pkRes] = await Promise.all([
    client.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1
       ORDER BY ordinal_position`,
      [table],
    ),
    client.query<{ column_name: string }>(
      `SELECT kcu.column_name
       FROM information_schema.table_constraints tc
       JOIN information_schema.key_column_usage kcu
         ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
       WHERE tc.constraint_type = 'PRIMARY KEY'
         AND tc.table_schema = 'public'
         AND tc.table_name = $1
       ORDER BY kcu.ordinal_position`,
      [table],
    ),
  ]);

  const allColumns = colRes.rows.map((r) => r.column_name);
  return {
    allColumns,
    hasUpdatedAt: allColumns.includes("updated_at"),
    primaryKeys: pkRes.rows.map((r) => r.column_name),
  };
}

async function upsertRows(
  client: pg.PoolClient,
  table: string,
  columns: string[],
  primaryKeys: string[],
  rows: Record<string, unknown>[],
): Promise<number> {
  if (rows.length === 0) return 0;

  const nonPkCols = columns.filter((c) => !primaryKeys.includes(c));
  const colList = columns.map((c) => `"${c}"`).join(", ");
  const conflictTarget = primaryKeys.map((c) => `"${c}"`).join(", ");

  let affected = 0;
  for (const row of rows) {
    const vals = columns.map((c) => row[c]);
    const placeholders = columns.map((_, i) => `$${i + 1}`).join(", ");

    let sql: string;
    if (nonPkCols.length === 0) {
      sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})
             ON CONFLICT (${conflictTarget}) DO NOTHING`;
    } else {
      const setClause = nonPkCols
        .map((c) => `"${c}" = EXCLUDED."${c}"`)
        .join(", ");
      sql = `INSERT INTO "${table}" (${colList}) VALUES (${placeholders})
             ON CONFLICT (${conflictTarget}) DO UPDATE SET ${setClause}
             WHERE EXCLUDED.updated_at > "${table}".updated_at`;
    }

    const result = await client.query(sql, vals);
    affected += result.rowCount ?? 0;
  }

  return affected;
}

export async function runBidirSync(
  neonUrl: string,
  replitUrl: string,
  configs: BidirTableConfig[],
): Promise<BidirTableResult[]> {
  if (configs.length === 0) return [];

  const neonPool = new pg.Pool({ connectionString: neonUrl, max: 2 });
  const replitPool = new pg.Pool({ connectionString: replitUrl, max: 2 });
  const results: BidirTableResult[] = [];

  try {
    for (const { table, fields } of configs) {
      logger.info({ table }, "Starting bidirectional sync for table");
      const neonClient = await neonPool.connect();
      const replitClient = await replitPool.connect();

      try {
        const meta = await getTableMeta(neonClient, table);

        if (meta.primaryKeys.length === 0) {
          logger.warn({ table }, "Skipping: no primary key");
          results.push({
            table,
            rowsPushedToNeon: 0,
            rowsPulledFromNeon: 0,
            error: "No primary key found",
          });
          continue;
        }
        if (!meta.hasUpdatedAt) {
          logger.warn({ table }, "Skipping: no updated_at column");
          results.push({
            table,
            rowsPushedToNeon: 0,
            rowsPulledFromNeon: 0,
            error: "No updated_at column found",
          });
          continue;
        }

        const required = new Set([...meta.primaryKeys, "updated_at"]);
        const syncColumns =
          fields && fields.length > 0
            ? [
                ...new Set([
                  ...fields.filter((f) => meta.allColumns.includes(f)),
                  ...required,
                ]),
              ]
            : meta.allColumns;

        const colList = syncColumns.map((c) => `"${c}"`).join(", ");

        const [neonRows, replitRows] = await Promise.all([
          neonClient.query<Record<string, unknown>>(
            `SELECT ${colList} FROM "${table}"`,
          ),
          replitClient.query<Record<string, unknown>>(
            `SELECT ${colList} FROM "${table}"`,
          ),
        ]);

        const [rowsPushedToNeon, rowsPulledFromNeon] = await Promise.all([
          upsertRows(
            neonClient,
            table,
            syncColumns,
            meta.primaryKeys,
            replitRows.rows,
          ),
          upsertRows(
            replitClient,
            table,
            syncColumns,
            meta.primaryKeys,
            neonRows.rows,
          ),
        ]);

        logger.info(
          { table, rowsPushedToNeon, rowsPulledFromNeon },
          "Bidirectional sync complete for table",
        );
        results.push({ table, rowsPushedToNeon, rowsPulledFromNeon });
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        logger.error({ err, table }, "Bidirectional sync failed for table");
        results.push({
          table,
          rowsPushedToNeon: 0,
          rowsPulledFromNeon: 0,
          error,
        });
      } finally {
        neonClient.release();
        replitClient.release();
      }
    }
  } finally {
    await Promise.all([neonPool.end(), replitPool.end()]);
  }

  return results;
}

export async function validateBidirConfig(
  neonUrl: string,
  configs: BidirTableConfig[],
): Promise<void> {
  if (configs.length === 0) return;
  const pool = new pg.Pool({ connectionString: neonUrl, max: 1 });
  const client = await pool.connect();
  try {
    for (const { table } of configs) {
      const meta = await getTableMeta(client, table);
      if (meta.primaryKeys.length === 0) {
        logger.warn(
          { table },
          "BIDIRECTIONAL_TABLES: table has no primary key — it will be skipped during sync",
        );
      }
      if (!meta.hasUpdatedAt) {
        logger.warn(
          { table },
          "BIDIRECTIONAL_TABLES: table has no 'updated_at' column — it will be skipped during sync",
        );
      }
    }
  } finally {
    client.release();
    await pool.end();
  }
}

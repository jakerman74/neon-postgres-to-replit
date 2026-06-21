import { spawn } from "child_process";
import { logger } from "./logger";
import { sendSyncFailureAlert } from "./alert";

export interface SyncStatus {
  lastRunAt: Date | null;
  lastRunSuccess: boolean | null;
  lastRunDurationMs: number | null;
  lastRunError: string | null;
  isRunning: boolean;
}

export const syncStatus: SyncStatus = {
  lastRunAt: null,
  lastRunSuccess: null,
  lastRunDurationMs: null,
  lastRunError: null,
  isRunning: false,
};

function pipeSync(neonUrl: string, targetUrl: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const dump = spawn(
      "pg_dump",
      ["--no-owner", "--no-acl", "--clean", "--if-exists", neonUrl],
      { stdio: ["ignore", "pipe", "pipe"] },
    );

    const restore = spawn(
      "psql",
      ["-v", "ON_ERROR_STOP=1", targetUrl],
      { stdio: ["pipe", "pipe", "pipe"] },
    );

    let dumpStderr = "";
    let restoreStderr = "";

    dump.stderr.on("data", (chunk: Buffer) => {
      dumpStderr += chunk.toString();
    });
    restore.stderr.on("data", (chunk: Buffer) => {
      restoreStderr += chunk.toString();
    });

    dump.stdout.pipe(restore.stdin);

    dump.on("error", (err) => reject(new Error(`pg_dump error: ${err.message}`)));
    restore.on("error", (err) => reject(new Error(`psql error: ${err.message}`)));

    let dumpCode: number | null = null;
    let restoreCode: number | null = null;

    const checkDone = () => {
      if (dumpCode === null || restoreCode === null) return;

      if (dumpCode !== 0) {
        reject(
          new Error(`pg_dump exited with code ${dumpCode}. stderr: ${dumpStderr.trim()}`),
        );
      } else if (restoreCode !== 0) {
        reject(
          new Error(`psql exited with code ${restoreCode}. stderr: ${restoreStderr.trim()}`),
        );
      } else {
        if (dumpStderr || restoreStderr) {
          logger.warn({ dumpStderr: dumpStderr.trim(), restoreStderr: restoreStderr.trim() }, "Sync completed with warnings");
        }
        resolve();
      }
    };

    dump.on("close", (code) => {
      dumpCode = code ?? 1;
      checkDone();
    });
    restore.on("close", (code) => {
      restoreCode = code ?? 1;
      checkDone();
    });
  });
}

export async function runSync(): Promise<void> {
  const neonUrl = process.env["NEON_DATABASE_URL"];
  const targetUrl = process.env["DATABASE_URL"];

  if (!neonUrl) {
    throw new Error("NEON_DATABASE_URL is not set — cannot run sync");
  }
  if (!targetUrl) {
    throw new Error("DATABASE_URL is not set — cannot run sync");
  }

  if (syncStatus.isRunning) {
    logger.warn("Sync already in progress, skipping");
    return;
  }

  syncStatus.isRunning = true;
  const startTime = Date.now();
  logger.info("Starting Neon → Replit Postgres sync");

  try {
    await pipeSync(neonUrl, targetUrl);

    const durationMs = Date.now() - startTime;
    syncStatus.lastRunAt = new Date();
    syncStatus.lastRunSuccess = true;
    syncStatus.lastRunDurationMs = durationMs;
    syncStatus.lastRunError = null;
    logger.info({ durationMs }, "Neon → Replit Postgres sync completed successfully");
  } catch (err) {
    const durationMs = Date.now() - startTime;
    const errorMessage = err instanceof Error ? err.message : String(err);
    syncStatus.lastRunAt = new Date();
    syncStatus.lastRunSuccess = false;
    syncStatus.lastRunDurationMs = durationMs;
    syncStatus.lastRunError = errorMessage;
    logger.error({ err, durationMs }, "Neon → Replit Postgres sync failed");
    await sendSyncFailureAlert({
      errorMessage,
      timestamp: syncStatus.lastRunAt!,
      durationMs,
    });
    throw err;
  } finally {
    syncStatus.isRunning = false;
  }
}

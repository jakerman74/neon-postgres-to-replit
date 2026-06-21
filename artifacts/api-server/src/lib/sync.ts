import { exec } from "child_process";
import { promisify } from "util";
import { logger } from "./logger";

const execAsync = promisify(exec);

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
    const dumpCmd = `pg_dump --no-owner --no-acl --clean --if-exists "${neonUrl}"`;
    const restoreCmd = `psql "${targetUrl}"`;
    const fullCmd = `${dumpCmd} | ${restoreCmd}`;

    const { stderr } = await execAsync(fullCmd, {
      shell: "/bin/sh",
      maxBuffer: 100 * 1024 * 1024,
    });

    if (stderr) {
      logger.warn({ stderr }, "Sync completed with stderr output");
    }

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
    throw err;
  } finally {
    syncStatus.isRunning = false;
  }
}

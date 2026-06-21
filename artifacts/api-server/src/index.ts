import cron from "node-cron";
import app from "./app";
import { logger } from "./lib/logger";
import { runSync } from "./lib/sync";
import { parseBidirConfig, validateBidirConfig } from "./lib/bidir-sync";

const rawPort = process.env["PORT"];

if (!rawPort) {
  throw new Error(
    "PORT environment variable is required but was not provided.",
  );
}

const port = Number(rawPort);

if (Number.isNaN(port) || port <= 0) {
  throw new Error(`Invalid PORT value: "${rawPort}"`);
}

if (!process.env["DATABASE_URL"]) {
  logger.warn(
    "DATABASE_URL is not set — the server will fail to connect to Postgres. " +
      "Provision a database and set this secret.",
  );
}

if (!process.env["NEON_DATABASE_URL"]) {
  logger.warn(
    "NEON_DATABASE_URL is not set — the Neon → Replit sync will not run. " +
      "Set this secret to enable daily syncing from your Neon database.",
  );
}

const rawBidir = process.env["BIDIRECTIONAL_TABLES"];
if (rawBidir) {
  try {
    const bidirConfigs = parseBidirConfig(rawBidir);
    logger.info(
      { tables: bidirConfigs.map((c) => c.table) },
      "Bidirectional sync configured",
    );
    if (process.env["NEON_DATABASE_URL"]) {
      validateBidirConfig(process.env["NEON_DATABASE_URL"], bidirConfigs).catch(
        (err: unknown) => {
          logger.warn({ err }, "Could not validate BIDIRECTIONAL_TABLES config against Neon schema");
        },
      );
    }
  } catch (err) {
    logger.error({ err }, "Invalid BIDIRECTIONAL_TABLES config — bidirectional sync will be skipped");
  }
}

app.listen(port, (err) => {
  if (err) {
    logger.error({ err }, "Error listening on port");
    process.exit(1);
  }

  logger.info({ port }, "Server listening");

  const schedule = process.env["SYNC_CRON_SCHEDULE"] ?? "0 0 * * *";
  cron.schedule(
    schedule,
    () => {
      logger.info(
        { schedule },
        "Cron: starting scheduled Neon → Replit Postgres sync",
      );
      runSync().catch((err: unknown) => {
        logger.error({ err }, "Cron: scheduled sync failed");
      });
    },
    { timezone: "UTC" },
  );

  logger.info(
    { schedule, timezone: "UTC" },
    "Neon → Replit Postgres sync cron job registered",
  );
});

import { Router, type IRouter } from "express";
import { runSync, syncStatus } from "../lib/sync";
import { logger } from "../lib/logger";

const router: IRouter = Router();

router.get("/sync/status", (_req, res) => {
  res.json({
    lastRunAt: syncStatus.lastRunAt,
    lastRunSuccess: syncStatus.lastRunSuccess,
    lastRunDurationMs: syncStatus.lastRunDurationMs,
    lastRunError: syncStatus.lastRunError,
    isRunning: syncStatus.isRunning,
    bidirectionalTables: syncStatus.bidirectionalTables,
  });
});

router.post("/sync/trigger", (_req, res) => {
  if (syncStatus.isRunning) {
    res.status(409).json({ error: "Sync is already in progress" });
    return;
  }

  const triggeredAt = new Date();
  logger.info("Manual sync triggered via POST /api/sync/trigger");

  runSync().catch((err: unknown) => {
    logger.error({ err }, "Manual sync failed");
  });

  res.json({ message: "Sync triggered", triggeredAt });
});

export default router;

import nodemailer from "nodemailer";
import { logger } from "./logger";

export interface SyncFailureAlert {
  errorMessage: string;
  timestamp: Date;
  durationMs: number;
}

async function sendWebhookAlert(webhookUrl: string, alert: SyncFailureAlert): Promise<void> {
  const timestamp = alert.timestamp.toISOString();
  const durationSec = (alert.durationMs / 1000).toFixed(1);

  const body = JSON.stringify({
    text: `🚨 *Sync failed* at ${timestamp} (after ${durationSec}s)\n\`\`\`${alert.errorMessage}\`\`\``,
    attachments: [
      {
        color: "danger",
        fields: [
          { title: "Error", value: alert.errorMessage, short: false },
          { title: "Timestamp", value: timestamp, short: true },
          { title: "Duration", value: `${durationSec}s`, short: true },
        ],
      },
    ],
  });

  const response = await fetch(webhookUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  });

  if (!response.ok) {
    throw new Error(`Webhook responded with ${response.status} ${response.statusText}`);
  }
}

async function sendEmailAlert(toAddress: string, alert: SyncFailureAlert): Promise<void> {
  const smtpUrl = process.env["SMTP_URL"];
  if (!smtpUrl) {
    throw new Error("SYNC_ALERT_EMAIL is set but SMTP_URL is not — cannot send email alert");
  }

  const transport = nodemailer.createTransport(smtpUrl);
  const timestamp = alert.timestamp.toISOString();
  const durationSec = (alert.durationMs / 1000).toFixed(1);

  await transport.sendMail({
    from: process.env["SMTP_FROM"] ?? "noreply@sync-alert",
    to: toAddress,
    subject: `[SYNC FAILURE] Neon → Replit sync failed at ${timestamp}`,
    text: [
      `A database sync failed and requires your attention.`,
      ``,
      `Timestamp : ${timestamp}`,
      `Duration  : ${durationSec}s`,
      `Error     : ${alert.errorMessage}`,
    ].join("\n"),
    html: `
      <h2 style="color:#c0392b">🚨 Sync Failed</h2>
      <table cellpadding="6" style="border-collapse:collapse;font-family:monospace">
        <tr><td><strong>Timestamp</strong></td><td>${timestamp}</td></tr>
        <tr><td><strong>Duration</strong></td><td>${durationSec}s</td></tr>
        <tr><td><strong>Error</strong></td><td style="color:#c0392b">${alert.errorMessage.replace(/</g, "&lt;")}</td></tr>
      </table>
    `,
  });
}

export async function sendSyncFailureAlert(alert: SyncFailureAlert): Promise<void> {
  const webhookUrl = process.env["SYNC_ALERT_WEBHOOK_URL"];
  const alertEmail = process.env["SYNC_ALERT_EMAIL"];

  if (!webhookUrl && !alertEmail) {
    return;
  }

  const tasks: Promise<void>[] = [];

  if (webhookUrl) {
    tasks.push(
      sendWebhookAlert(webhookUrl, alert).catch((err) => {
        logger.error({ err }, "Failed to send sync failure webhook alert");
      }),
    );
  }

  if (alertEmail) {
    tasks.push(
      sendEmailAlert(alertEmail, alert).catch((err) => {
        logger.error({ err }, "Failed to send sync failure email alert");
      }),
    );
  }

  await Promise.all(tasks);
}

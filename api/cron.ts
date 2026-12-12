import type { ApiRequest, ApiResponse } from "../src/lib/api-types.js";
import { summarizeNseCashCalendar } from "../src/lib/nse-cash-calendar.js";
import { summarizeScheduledScan } from "../src/lib/cron-health.js";
import { runScan } from "../src/lib/scanner.js";

export const config = { maxDuration: 60 };

export default async function handler(req: ApiRequest, res: ApiResponse) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res.status(503).json({ error: "Scheduled scans are disabled until CRON_SECRET is configured in the deployment environment." });
  }
  if (req.headers.authorization !== `Bearer ${secret}`) {
    return res.status(401).json({ error: "Unauthorized cron request." });
  }

  try {
    const cronStartedAt = Date.now();
    const result = await runScan({ forceRefresh: true });
    const summary = summarizeScheduledScan(result);
    return res.status(summary.ok ? 200 : 502).json({ ...summary, cashCalendarFreshness: summarizeNseCashCalendar(result, cronStartedAt) });
  } catch {
    return res.status(502).json({ ok: false, error: "Scheduled scan failed." });
  }
}

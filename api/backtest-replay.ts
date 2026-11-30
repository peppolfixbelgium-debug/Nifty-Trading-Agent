import type { ApiRequest, ApiResponse } from "../src/lib/api-types.js";
import { runBacktestFromSnapshot } from "../src/lib/backtest-snapshot-replay.js";

export const config = { maxDuration: 60 };

type ReplayRequest = ApiRequest & { body?: unknown };

export default function handler(req: ReplayRequest, res: ApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const body = req.body;
  const snapshot = typeof body === "object" && body !== null && "snapshot" in body
    ? (body as { snapshot: unknown }).snapshot
    : body;

  try {
    const result = runBacktestFromSnapshot(snapshot);
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    return res.status(200).json(result);
  } catch (error) {
    const detail = error instanceof Error ? error.message : "Unknown snapshot replay error";
    res.setHeader("Cache-Control", "no-store");
    return res.status(422).json({
      error: "The archived backtest snapshot could not be replayed.",
      detail,
      hint: "Check that the snapshot JSON is complete, unmodified and uses a supported simulator version."
    });
  }
}

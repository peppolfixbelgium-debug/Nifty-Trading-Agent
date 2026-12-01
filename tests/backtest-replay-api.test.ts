import test from "node:test";
import assert from "node:assert/strict";
import type { ApiRequest, ApiResponse } from "../src/lib/api-types.js";
import { runHistoricalBacktest } from "../src/lib/backtest.js";
import replayHandler from "../api/backtest-replay.js";
import { expectedNseDailySessions } from "../src/lib/nse-session-calendar.js";

type ReplayRequest = ApiRequest & { body?: unknown };

type HandlerResult = {
  statusCode: number;
  headers: Record<string, string>;
  body: unknown;
};

function invokeHandler(method: string, body?: unknown): HandlerResult {
  const result: HandlerResult = { statusCode: 0, headers: {}, body: null };
  const response = {
    setHeader(name: string, value: string | number | readonly string[]) {
      result.headers[name.toLowerCase()] = String(value);
      return response;
    },
    status(code: number) {
      result.statusCode = code;
      return response;
    },
    json(payload: unknown) {
      result.body = payload;
      return response;
    }
  } as unknown as ApiResponse;

  replayHandler(
    { method, body, query: {} } as unknown as ReplayRequest,
    response
  );
  return result;
}

function yahooPayload(symbol: string, startSeconds: number, endSeconds: number): unknown {
  const fromDate = new Date((startSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const toDate = new Date((endSeconds + 19_800) * 1000).toISOString().slice(0, 10);
  const dates = expectedNseDailySessions(fromDate, toDate);
  const closes = dates.map((_, index) => (symbol === "^NSEI" ? 20_000 : 100) + index * 0.1);
  return {
    chart: {
      result: [{
        timestamp: dates.map((date) => Math.floor(Date.parse(date + "T00:00:00Z") / 1000)),
        indicators: {
          quote: [{
            open: closes.map((close) => close - 0.05),
            high: closes.map((close) => close + 0.1),
            low: closes.map((close) => close - 0.15),
            close: closes,
            volume: closes.map(() => 100_000)
          }]
        }
      }],
      error: null
    }
  };
}

test("backtest replay API only accepts POST", () => {
  const response = invokeHandler("GET");
  assert.equal(response.statusCode, 405);
  assert.equal(response.headers.allow, "POST");
  assert.deepEqual(response.body, { error: "Method not allowed. Use POST." });
});

test("backtest replay API rejects an empty body before attempting replay", () => {
  const response = invokeHandler("POST");
  assert.equal(response.statusCode, 400);
  assert.deepEqual(response.body, { error: "A snapshot JSON body is required." });
});

test("backtest replay API rejects oversized snapshot requests", () => {
  const response = invokeHandler("POST", { snapshot: { payload: "x".repeat(4 * 1024 * 1024) } });
  assert.equal(response.statusCode, 413);
  assert.equal(
    (response.body as { error?: string }).error,
    "The snapshot exceeds the 4 MB replay request limit."
  );
});

test("backtest replay API rejects invalid snapshots without invoking a data provider", () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("Replay API must not fetch market data.");
  };
  try {
    const response = invokeHandler("POST", { snapshot: { format: "invalid" } });
    assert.equal(response.statusCode, 422);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(
      (response.body as { error?: string }).error,
      "The archived backtest snapshot could not be replayed."
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("backtest replay API returns a result without provider fetch or broker side effects", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input.toString());
    const symbol = decodeURIComponent(url.pathname.split("/").at(-1) ?? "");
    return new Response(JSON.stringify(yahooPayload(
      symbol,
      Number(url.searchParams.get("period1")),
      Number(url.searchParams.get("period2"))
    )), { status: 200, headers: { "content-type": "application/json" } });
  };

  let snapshot;
  try {
    const original = await runHistoricalBacktest({
      years: 3,
      capitalInr: 100_000,
      riskPerTradeInr: 1_000,
      costBpsPerSide: 15,
      includeSnapshot: true
    });
    snapshot = original.dataSnapshot;
    assert.ok(snapshot);
  } finally {
    globalThis.fetch = originalFetch;
  }

  globalThis.fetch = async () => {
    throw new Error("A provider request occurred during snapshot replay.");
  };
  try {
    const response = invokeHandler("POST", { snapshot });
    assert.equal(response.statusCode, 200);
    assert.equal(response.headers["cache-control"], "no-store");
    assert.equal(response.headers["x-content-type-options"], "nosniff");
    const payload = response.body as {
      dataSource?: string;
      runMetadata?: { inputFingerprint?: string };
      rankingEligibility?: { eligible?: boolean };
    };
    assert.equal(payload.dataSource, "Archived Yahoo Finance daily candles (unofficial; SHA-256 input verified)");
    assert.equal(payload.runMetadata?.inputFingerprint, snapshot!.inputFingerprint);
    assert.equal(payload.rankingEligibility?.eligible, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

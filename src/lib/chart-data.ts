import { INDEX_UNIVERSE } from "./index-universe.js";
import { UNIVERSE } from "./universe.js";
import { listingChartSymbol, normalizeChartTicker } from "./chart-symbol.js";
import { getNseCatalogue, type CatalogueSnapshot } from "./nse-catalogue-source.js";
import type { Candle } from "./types.js";
import { delayLabel, istSessionDate, softErrorMessage, type SourceProvenance } from "./source-governance.js";

export type ChartRange = "1D" | "5D" | "1M" | "6M" | "1Y" | "5Y";
export type ChartSymbol = { symbol: string; name: string };

export type MarketChartResponse = {
  symbol: string;
  name: string;
  range: ChartRange;
  interval: string;
  dataSource: string;
  freshness: "intraday-provider-snapshot" | "completed-candles";
  generatedAt: string;
  instrumentSource?: "curated" | "NSE listing file";
  provenance: SourceProvenance;
  candles: Candle[];
};

const ALLOWED_SYMBOLS: ChartSymbol[] = [...INDEX_UNIVERSE, ...UNIVERSE];
const SYMBOLS = new Map(ALLOWED_SYMBOLS.map((item) => [item.symbol, item]));
const PRESETS: Record<ChartRange, { range: string; interval: string; description: string }> = {
  "1D": { range: "1d", interval: "5m", description: "5-minute intraday candles" },
  "5D": { range: "5d", interval: "15m", description: "15-minute intraday candles" },
  "1M": { range: "1mo", interval: "30m", description: "30-minute candles" },
  "6M": { range: "6mo", interval: "1d", description: "Daily candles" },
  "1Y": { range: "1y", interval: "1d", description: "Daily candles" },
  "5Y": { range: "5y", interval: "1wk", description: "Weekly candles" }
};
const CACHE_MS = 60_000;

type YahooPayload = {
  chart?: {
    result?: Array<{
      timestamp?: number[];
      meta?: { symbol?: string };
      indicators?: {
        quote?: Array<{
          open?: Array<number | null>;
          high?: Array<number | null>;
          low?: Array<number | null>;
          close?: Array<number | null>;
          volume?: Array<number | null>;
        }>;
      };
    }>;
    error?: { description?: string } | null;
  };
};

function indiaDate(time: number): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date(time));
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return String(values.year) + "-" + String(values.month) + "-" + String(values.day);
}

let cache: { key: string; expires: number; value: MarketChartResponse } | null = null;

export function listChartSymbols(): ChartSymbol[] {
  return ALLOWED_SYMBOLS;
}

export class ChartLookupError extends Error {
  constructor(message: string, public readonly status: 400 | 503) { super(message); }
}
export async function resolveChartSymbol(value: string, load: () => Promise<CatalogueSnapshot> = getNseCatalogue): Promise<ChartSymbol & { instrumentSource: "curated" | "NSE listing file" }> {
  const candidate = value.trim().toUpperCase();
  const normalized = normalizeChartTicker(candidate);
  const known = SYMBOLS.get(candidate) ?? (normalized ? SYMBOLS.get(normalized) : undefined);
  if (known) return { ...known, instrumentSource: "curated" };
  // Only an explicit NSE suffix is accepted for non-curated instruments. The client adds it.
  if (!normalized || !candidate.endsWith(".NS")) throw new ChartLookupError("That instrument is not in the supported chart universe. Enter an NSE equity ticker.", 400);
  let snapshot: CatalogueSnapshot;
  try { snapshot = await load(); }
  catch { throw new ChartLookupError("NSE listing verification is unavailable. Try a curated instrument or retry later.", 503); }
  if (snapshot.stale) throw new ChartLookupError("NSE listing verification is outdated. Try a curated instrument or retry later.", 503);
  const listing = snapshot.rows.find(row => listingChartSymbol(row) === normalized);
  if (!listing) throw new ChartLookupError("That instrument is not in the supported chart universe. No matching NSE EQ listing was verified.", 400);
  return { symbol: normalized, name: listing.name, instrumentSource: "NSE listing file" };
}

export async function getMarketChart(symbolValue: string, rangeValue: string, forceRefresh = false, dependencies: { loadCatalogue?: () => Promise<CatalogueSnapshot>; fetcher?: typeof fetch } = {}): Promise<MarketChartResponse> {
  const stock = await resolveChartSymbol(symbolValue, dependencies.loadCatalogue);
  const range = (Object.keys(PRESETS) as ChartRange[]).includes(rangeValue as ChartRange)
    ? rangeValue as ChartRange : "1Y";
  const preset = PRESETS[range];
  const key = stock.symbol + ":" + range;
  if (!forceRefresh && cache && cache.key === key && cache.expires > Date.now()) {
    return { ...cache.value, provenance: { ...cache.value.provenance, cached: true } };
  }

  const url = new URL("https://query1.finance.yahoo.com/v8/finance/chart/" + encodeURIComponent(stock.symbol));
  url.searchParams.set("range", preset.range);
  url.searchParams.set("interval", preset.interval);
  url.searchParams.set("events", "div,splits");
  url.searchParams.set("includePrePost", "false");
  const response = await (dependencies.fetcher ?? fetch)(url, {
    headers: {
      accept: "application/json",
      "user-agent": "Mozilla/5.0 (compatible; NiftyTradingAgentChart/1.0)"
    },
    signal: AbortSignal.timeout(12_000)
  });
  if (!response.ok) throw new Error("Chart data provider returned HTTP " + response.status + ".");
  const payload = await response.json() as YahooPayload;
  const soft = softErrorMessage(payload);
  if (soft && !payload.chart?.result?.length) throw new Error(soft);
  if (payload.chart?.error) {
    throw new Error(payload.chart.error.description || "Chart data unavailable for " + stock.symbol + ".");
  }
  const result = payload.chart?.result?.[0];
  if (result?.meta?.symbol && result.meta.symbol !== stock.symbol) throw new Error("Chart provider returned a different instrument.");
  if (stock.instrumentSource === "NSE listing file" && result?.meta?.symbol !== stock.symbol) throw new Error("Chart provider could not confirm the requested instrument.");
  const timestamps = result?.timestamp ?? [];
  const quote = result?.indicators?.quote?.[0];
  if (!quote || timestamps.length === 0) throw new Error("No candles returned for " + stock.symbol + " in the selected period.");

  const today = indiaDate(Date.now());
  const candles: Candle[] = [];
  for (let index = 0; index < timestamps.length; index += 1) {
    const timestamp = timestamps[index];
    const open = quote.open?.[index];
    const high = quote.high?.[index];
    const low = quote.low?.[index];
    const close = quote.close?.[index];
    const volume = quote.volume?.[index] ?? null;
    if (![timestamp, open, high, low, close].every((value) => typeof value === "number" && Number.isFinite(value))) continue;
    const time = (timestamp as number) * 1000;
    // For daily/weekly bars, avoid presenting the unfinished current session/week as a completed candle.
    if (preset.interval === "1d" && indiaDate(time) >= today) continue;
    const safeOpen = open as number;
    const safeHigh = high as number;
    const safeLow = low as number;
    const safeClose = close as number;
    if (
      safeOpen <= 0 || safeClose <= 0 || safeHigh < Math.max(safeOpen, safeClose) ||
      safeLow > Math.min(safeOpen, safeClose) || safeHigh < safeLow
    ) continue;
    candles.push({
      time,
      open: safeOpen,
      high: safeHigh,
      low: safeLow,
      close: safeClose,
      volume: typeof volume === "number" && Number.isFinite(volume) && volume >= 0 ? volume : null
    });
  }
  // Yahoo's weekly timestamp represents the week's first session; the last weekly bar can still be forming.
  if (range === "5Y" && candles.length) candles.pop();
  if (candles.length === 0) throw new Error("No complete candles are available for this instrument and period.");

  const output: MarketChartResponse = {
    symbol: stock.symbol,
    name: stock.name,
    range,
    interval: preset.interval,
    dataSource: "Yahoo Finance chart endpoint (unofficial)",
    freshness: ["1D", "5D", "1M"].includes(range) ? "intraday-provider-snapshot" : "completed-candles",
    generatedAt: new Date().toISOString(),
    instrumentSource: stock.instrumentSource,
    provenance: {
      provider: "Yahoo Finance chart endpoint (unofficial)",
      delayClass: ["1D", "5D", "1M"].includes(range) ? "provider-snapshot" : "end-of-day",
      timezone: "Asia/Kolkata",
      delayLabel: delayLabel(["1D", "5D", "1M"].includes(range) ? "provider-snapshot" : "end-of-day"),
      priceAdjustment: "unknown",
      corporateActionsChecked: false,
      volumeUnit: stock.symbol.startsWith("^") ? "index volume units (provider-reported)" : "shares (provider-reported)",
      sessionStart: istSessionDate(candles[0]!.time),
      sessionEnd: istSessionDate(candles[candles.length - 1]!.time),
      cached: false,
      retrievedAt: new Date().toISOString()
    },
    candles
  };
  cache = { key, expires: Date.now() + CACHE_MS, value: output };
  return output;
}


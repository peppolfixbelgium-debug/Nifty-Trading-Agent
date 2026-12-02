import type { Candle } from "./types.js";
import { adjustCandlesForCorporateActions, type CorporateActionEvent } from "./corporate-actions.js";
import { resolveSymbolAsOf, type SymbolLifecycleRegistry } from "./symbol-continuity.js";

export type HistoricalRawHistory = { symbol: string; candles: readonly Candle[] };
export type HistoricalProviderIssue = { code: "INVALID_SYMBOL" | "UNRESOLVED_SYMBOL" | "CORPORATE_ACTION_FAILURE" | "DUPLICATE_CANDLE" | "INVALID_CANDLE"; symbol: string; date: string | null; message: string };
export type HistoricalInstrumentCandle = Candle & { symbol: string; tradable: boolean; delisted: boolean };
export type HistoricalInstrumentSeries = { instrumentId: string; symbols: string[]; candles: HistoricalInstrumentCandle[]; firstDate: string; lastDate: string; sessionCount: number };
export type HistoricalProviderResult = { status: "LIMITED" | "FAIL"; series: HistoricalInstrumentSeries[]; issues: HistoricalProviderIssue[]; notes: string[] };

/**
 * Joins raw, symbol-keyed EOD histories through a validated effective-dated
 * lifecycle registry, then applies split/bonus adjustments per ticker segment.
 * It deliberately never promotes this output to complete/verified market data.
 */
export function buildHistoricalInstrumentSeries(input: {
  histories: readonly HistoricalRawHistory[];
  lifecycle: SymbolLifecycleRegistry;
  corporateActions?: readonly CorporateActionEvent[];
}): HistoricalProviderResult {
  const issues: HistoricalProviderIssue[] = [];
  if (input.lifecycle.status !== "PASS") {
    return { status: "FAIL", series: [], issues: [{ code: "UNRESOLVED_SYMBOL", symbol: "*", date: null, message: "Symbol lifecycle registry failed validation." }], notes: ["No historical series emitted from an invalid lifecycle registry."] };
  }
  const byInstrument = new Map<string, HistoricalInstrumentCandle[]>();
  const symbolsByInstrument = new Map<string, Set<string>>();
  for (const history of input.histories) {
    const symbol = history.symbol.trim().toUpperCase();
    if (!/^[A-Z0-9&.-]+$/.test(symbol)) {
      issues.push({ code: "INVALID_SYMBOL", symbol, date: null, message: "Raw history has an invalid ticker." });
      continue;
    }
    const seenSessions = new Set<number>();
    let hasDuplicateSession = false;
    for (const candle of history.candles) {
      if (seenSessions.has(candle.time)) {
        issues.push({ code: "DUPLICATE_CANDLE", symbol, date: Number.isFinite(candle.time) ? new Date(candle.time).toISOString().slice(0, 10) : null, message: "Raw ticker history contains more than one candle for the same session." });
        hasDuplicateSession = true;
        break;
      }
      seenSessions.add(candle.time);
    }
    if (hasDuplicateSession) continue;
    const actions = (input.corporateActions ?? []).filter((event) => event.symbol.trim().toUpperCase() === symbol);
    const adjusted = adjustCandlesForCorporateActions(symbol, history.candles, actions);
    if (adjusted.status !== "PASS") {
      issues.push({ code: "CORPORATE_ACTION_FAILURE", symbol, date: null, message: "Corporate-action validation failed; this ticker history is not emitted." });
      continue;
    }
    const output: HistoricalInstrumentCandle[] = [];
    for (const candle of adjusted.candles) {
      if (!Number.isFinite(candle.time)) {
        issues.push({ code: "INVALID_CANDLE", symbol, date: null, message: "Candle timestamp is invalid." });
        continue;
      }
      const date = new Date(candle.time).toISOString().slice(0, 10);
      const resolution = resolveSymbolAsOf(input.lifecycle, symbol, date);
      if (resolution.status !== "RESOLVED" || !resolution.instrumentId) {
        issues.push({ code: "UNRESOLVED_SYMBOL", symbol, date, message: "No date-valid instrument mapping exists; candle excluded." });
        continue;
      }
      output.push({ ...candle, symbol, tradable: resolution.tradable, delisted: resolution.delisted });
      const rows = byInstrument.get(resolution.instrumentId) ?? [];
      rows.push({ ...candle, symbol, tradable: resolution.tradable, delisted: resolution.delisted });
      byInstrument.set(resolution.instrumentId, rows);
      const names = symbolsByInstrument.get(resolution.instrumentId) ?? new Set<string>();
      names.add(symbol);
      symbolsByInstrument.set(resolution.instrumentId, names);
    }
  }
  const series: HistoricalInstrumentSeries[] = [];
  for (const [instrumentId, rows] of byInstrument) {
    rows.sort((a, b) => a.time - b.time);
    for (let i = 1; i < rows.length; i++) {
      if (rows[i]!.time === rows[i - 1]!.time) {
        issues.push({ code: "DUPLICATE_CANDLE", symbol: rows[i]!.symbol, date: new Date(rows[i]!.time).toISOString().slice(0, 10), message: "Multiple ticker histories resolve to the same instrument/session; conflicting or duplicate candles are not silently merged." });
      }
    }
    series.push({
      instrumentId,
      symbols: [...(symbolsByInstrument.get(instrumentId) ?? [])].sort(),
      candles: rows,
      firstDate: new Date(rows[0]!.time).toISOString().slice(0, 10),
      lastDate: new Date(rows.at(-1)!.time).toISOString().slice(0, 10),
      sessionCount: rows.length
    });
  }
  const status = issues.length ? "FAIL" : "LIMITED";
  return {
    status,
    series: status === "FAIL" ? [] : series.sort((a, b) => a.instrumentId.localeCompare(b.instrumentId)),
    issues,
    notes: [
      "LIMITED means structurally joined data only; source completeness, expected-symbol coverage and publisher authenticity are not established by this adapter.",
      "Historical candles remain available after delisting but are explicitly marked non-tradable from the effective date.",
      "Split/bonus adjustments are applied to pre-ex-date candles per ticker alias; dividends remain separate cash events.",
      "No liquidation price, delisting return, rights issue, demerger, merger, tax or cash-in-lieu treatment is inferred.",
      "This provider is not connected to the strategy backtester or live execution."
    ]
  };
}


export type ExploratoryBacktestStock = { symbol: string; name: string; candles: Candle[] };
export type ExploratoryBacktestBridge = {
  status: "LIMITED";
  stocks: ExploratoryBacktestStock[];
  warnings: string[];
};

/**
 * Explicit opt-in bridge for exploratory simulation only. It refuses failed
 * provider output and delisted histories because the current backtest engine
 * cannot yet enforce per-candle tradability or model delisting liquidation.
 */
export function toExploratoryBacktestStocks(input: {
  provider: HistoricalProviderResult;
  instrumentNames?: Readonly<Record<string, string>>;
  acknowledgeLimitedData: boolean;
}): ExploratoryBacktestBridge {
  if (!input.acknowledgeLimitedData) {
    throw new Error("Exploratory backtest requires explicit acknowledgement that historical data is LIMITED.");
  }
  if (input.provider.status !== "LIMITED" || input.provider.issues.length > 0) {
    throw new Error("Historical provider output is not eligible for exploratory backtesting; only clean LIMITED output is accepted.");
  }
  if (input.provider.series.length === 0) {
    throw new Error("Historical provider returned no instrument series.");
  }
  const stocks = input.provider.series.map((series) => {
    if (series.candles.some((candle) => candle.delisted || !candle.tradable)) {
      throw new Error("Delisted or non-tradable candles are present; current backtest engine cannot safely consume this series.");
    }
    return {
      symbol: series.instrumentId,
      name: input.instrumentNames?.[series.instrumentId] ?? series.instrumentId,
      candles: series.candles.map(({ time, open, high, low, close, volume }) => ({
        time, open, high, low, close, volume
      }))
    };
  });
  return {
    status: "LIMITED",
    stocks,
    warnings: [
      "Exploratory historical-provider bridge: source completeness, expected-universe coverage and publisher authenticity are not independently established.",
      "Only instruments with clean, non-delisted, tradable candles are included; this exclusion can introduce survivorship bias.",
      "This bridge does not enable live orders and is not a production-grade or ranking-eligible backtest dataset."
    ]
  };
}

import type { ScanResponse } from "./types.js";
import { verifiedDate } from "./scan-source-sessions.js";
import { scanCoverage } from "./scan-view.js";
export const SNAPSHOT_KEY = "nifty-v2-last-scan-v1";
export const MAX_SNAPSHOT_AGE = 7 * 24 * 60 * 60 * 1000;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const oneOf = (value: unknown, values: readonly string[]) => typeof value === "string" && values.includes(value);
const optionalSession = (value: unknown) => value === undefined || value === null || verifiedDate(value) !== null;
const nullable = (value: unknown) => value === null || finite(value);
const string = (value: unknown, limit: number) => typeof value === "string" && value.length > 0 && value.length <= limit;
const numericFields = ["lastPrice","changePct","sma20","sma50","sma200","rsi14","atr14","relativeVolume","trigger","stop","target","riskReward"];
const nonnegativeFields = ["quantity","positionValueInr","riskBudgetInr"];
export function validScanResponse(value: unknown): value is ScanResponse {
  if (!record(value) || !string(value.generatedAt, 64) || !Number.isFinite(Date.parse(value.generatedAt as string)) ||
      typeof value.cached !== "boolean" || !string(value.dataSource, 500) || !record(value.market) || !record(value.params) ||
      !Array.isArray(value.results) || value.results.length > 5000 || !Array.isArray(value.warnings) ||
      value.warnings.length > 1000 || !value.warnings.every(w=>string(w, 2000))) return false;
  const market=value.market, params=value.params;
  if (!optionalSession(market.sourceSessionDate) || !optionalSession(market.vixSourceSessionDate) || !string(market.ticker, 40) || !oneOf(market.regime,["BULLISH","MIXED","BEARISH","UNAVAILABLE"]) ||
      !oneOf(market.vixLabel,["NORMAL","ELEVATED","HIGH","UNAVAILABLE"]) ||
      !["lastPrice","changePct","sma50","sma200","vix"].every(k=>nullable(market[k])) ||
      !["capitalInr","requestedRiskInr","effectiveRiskInr","maxPositionPct","maxRiskPct"].every(k=>finite(params[k]) && Number(params[k])>0)) return false;
  const seen=new Set<string>();
  for (const row of value.results) {
    if (!record(row) || !optionalSession(row.sourceSessionDate) || !string(row.symbol,40) || !string(row.name,300) || !string(row.reason,2000) ||
        !oneOf(row.action,["TRIGGERED","WATCH","AVOID","INSUFFICIENT_DATA","ERROR"]) ||
        !numericFields.every(k=>nullable(row[k])) || !nonnegativeFields.every(k=>finite(row[k])&&Number(row[k])>=0) ||
        seen.has(String(row.symbol))) return false;
    seen.add(String(row.symbol));
  }
  return true;
}
export function canPreserveScan(value: ScanResponse): boolean {
  return scanCoverage(value.results).usable > 0 && value.market.regime !== "UNAVAILABLE";
}
export function decodeScanSnapshot(raw: string | null, now = Date.now()): ScanResponse | null {
  if (!raw || raw.length > 4_000_000) return null;
  try {
    const value:unknown=JSON.parse(raw);
    if(!validScanResponse(value)||!canPreserveScan(value))return null;
    const age=now-Date.parse(value.generatedAt);
    return age>=-5*60_000 && age<=MAX_SNAPSHOT_AGE?value:null;
  } catch {return null;}
}

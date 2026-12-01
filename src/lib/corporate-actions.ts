import type { Candle } from "./types.js";

export type CorporateActionType = "SPLIT" | "BONUS" | "DIVIDEND";
export type CorporateActionSource = {
  title: string;
  url: string;
  publishedDate: string | null;
  sha256: string;
};
export type CorporateActionEvent = {
  eventId: string;
  symbol: string;
  type: CorporateActionType;
  exDate: string;
  /** Shares received after the event for each old share held before it. */
  newShares: number;
  /** Old shares held before the event. */
  oldShares: number;
  /** Cash dividend per share held immediately before the ex-date. Required only for DIVIDEND. */
  cashPerShare?: number;
  source: CorporateActionSource;
};
export type CorporateActionIssue = {
  code: "INVALID_EVENT_ID" | "INVALID_SYMBOL" | "INVALID_DATE" | "INVALID_RATIO" |
    "INVALID_DIVIDEND" | "INVALID_SOURCE" | "DUPLICATE_EVENT" | "CONFLICTING_EVENTS" |
    "UNSORTED_CANDLES" | "INVALID_CANDLE";
  severity: "ERROR";
  eventId: string | null;
  message: string;
};
export type CorporateActionAdjustmentResult = {
  status: "PASS" | "FAIL";
  symbol: string;
  candles: Candle[];
  acceptedEvents: CorporateActionEvent[];
  dividendEvents: CorporateActionEvent[];
  issues: CorporateActionIssue[];
  notes: string[];
};

const SYMBOL = /^[A-Z0-9&.\\-]+$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const ISO_DATE = /^\\d{4}-\\d{2}-\\d{2}$/;

function validDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function officialUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      (url.hostname === "nseindia.com" || url.hostname.endsWith(".nseindia.com") ||
       url.hostname === "bseindia.com" || url.hostname.endsWith(".bseindia.com") ||
       url.hostname === "sebi.gov.in" || url.hostname.endsWith(".sebi.gov.in"));
  } catch {
    return false;
  }
}
function issue(issues: CorporateActionIssue[], code: CorporateActionIssue["code"], eventId: string | null, message: string) {
  issues.push({ code, severity: "ERROR", eventId, message });
}

/**
 * Applies split/bonus share-count adjustments to candles strictly before each
 * ex-date. Dividends are retained as separate cash events and never subtracted
 * from OHLC; this avoids mixing price adjustment with total-return accounting.
 * All event records require official-source provenance and a retained-file hash.
 */
export function adjustCandlesForCorporateActions(
  symbolInput: string,
  candles: readonly Candle[],
  events: readonly CorporateActionEvent[]
): CorporateActionAdjustmentResult {
  const symbol = symbolInput.trim().toUpperCase();
  const issues: CorporateActionIssue[] = [];
  if (!SYMBOL.test(symbol)) issue(issues, "INVALID_SYMBOL", null, "Instrument symbol is invalid.");

  let previousTime = Number.NEGATIVE_INFINITY;
  for (const candle of candles) {
    if (!Number.isFinite(candle.time) || candle.time <= previousTime) {
      issue(issues, "UNSORTED_CANDLES", null, "Candles must have strictly increasing timestamps with no duplicate sessions.");
      break;
    }
    previousTime = candle.time;
    if (![candle.open, candle.high, candle.low, candle.close].every((v) => Number.isFinite(v) && v > 0) ||
        candle.high < Math.max(candle.open, candle.close, candle.low) ||
        candle.low > Math.min(candle.open, candle.close, candle.high) ||
        (candle.volume !== null && (!Number.isFinite(candle.volume) || candle.volume < 0))) {
      issue(issues, "INVALID_CANDLE", null, "Candle contains invalid OHLC or volume values.");
      break;
    }
  }

  const ids = new Set<string>();
  const eventKeys = new Set<string>();
  const accepted: CorporateActionEvent[] = [];
  for (const event of events) {
    const eventId = event.eventId.trim();
    const eventSymbol = event.symbol.trim().toUpperCase();
    let valid = true;
    if (!eventId) { issue(issues, "INVALID_EVENT_ID", eventId || null, "Every event requires a stable event ID."); valid = false; }
    if (ids.has(eventId)) { issue(issues, "DUPLICATE_EVENT", eventId, "Duplicate corporate-action event ID."); valid = false; }
    ids.add(eventId);
    if (!SYMBOL.test(eventSymbol) || eventSymbol !== symbol) {
      issue(issues, "INVALID_SYMBOL", eventId || null, "Event symbol is invalid or does not match the instrument being adjusted."); valid = false;
    }
    if (!validDate(event.exDate)) { issue(issues, "INVALID_DATE", eventId || null, "Ex-date must be a real YYYY-MM-DD date."); valid = false; }
    if (!Number.isFinite(event.newShares) || !Number.isFinite(event.oldShares) ||
        event.newShares <= 0 || event.oldShares <= 0) {
      issue(issues, "INVALID_RATIO", eventId || null, "Share ratio must contain positive finite newShares and oldShares."); valid = false;
    }
    if (event.type === "DIVIDEND") {
      if (!Number.isFinite(event.cashPerShare) || (event.cashPerShare ?? 0) <= 0) {
        issue(issues, "INVALID_DIVIDEND", eventId || null, "Dividend requires a positive cashPerShare amount."); valid = false;
      }
    } else if (event.type !== "SPLIT" && event.type !== "BONUS") {
      issue(issues, "INVALID_RATIO", eventId || null, "Unsupported corporate-action type."); valid = false;
    }
    if (!event.source.title.trim() || !officialUrl(event.source.url) ||
        !SHA256.test(event.source.sha256) ||
        (event.source.publishedDate !== null && !validDate(event.source.publishedDate))) {
      issue(issues, "INVALID_SOURCE", eventId || null, "Event requires an official NSE/BSE/SEBI HTTPS source, valid SHA-256, title and valid optional publication date."); valid = false;
    }
    const key = event.exDate + "|" + eventSymbol + "|" + event.type;
    if (eventKeys.has(key)) {
      issue(issues, "CONFLICTING_EVENTS", eventId || null, "Multiple events of the same type for this symbol and ex-date require manual reconciliation.");
      valid = false;
    }
    eventKeys.add(key);
    if (valid) accepted.push({ ...event, symbol: eventSymbol, eventId });
  }

  const status = issues.length ? "FAIL" : "PASS";
  if (status === "FAIL") {
    return {
      status, symbol, candles: candles.map((candle) => ({ ...candle })),
      acceptedEvents: [], dividendEvents: [], issues,
      notes: ["No adjustments are applied if any candle or event fails validation."]
    };
  }

  const shareEvents = accepted.filter((event) => event.type !== "DIVIDEND")
    .sort((a, b) => a.exDate.localeCompare(b.exDate));
  const adjusted = candles.map((candle) => {
    const date = new Date(candle.time).toISOString().slice(0, 10);
    const factor = shareEvents
      .filter((event) => date < event.exDate)
      .reduce((product, event) => product * (event.oldShares / event.newShares), 1);
    const shareMultiplier = shareEvents
      .filter((event) => date < event.exDate)
      .reduce((product, event) => product * (event.newShares / event.oldShares), 1);
    return {
      ...candle,
      open: candle.open * factor,
      high: candle.high * factor,
      low: candle.low * factor,
      close: candle.close * factor,
      volume: candle.volume === null ? null : candle.volume * shareMultiplier
    };
  });

  return {
    status, symbol, candles: adjusted, acceptedEvents: accepted,
    dividendEvents: accepted.filter((event) => event.type === "DIVIDEND"),
    issues,
    notes: [
      "Split and bonus events adjust only candles strictly before the ex-date; ex-date and later prices remain unchanged.",
      "Historical OHLC is multiplied by oldShares/newShares and volume by newShares/oldShares.",
      "Dividends are exposed separately and are not deducted from prices; total-return accounting must credit cash on the appropriate entitlement/payment basis.",
      "The source checksum is validated as a declaration only; this function does not independently fetch or authenticate the source document.",
      "Rights issues, demergers, mergers, symbol changes, taxes and fractional-share cash-in-lieu are not yet modelled."
    ]
  };
}

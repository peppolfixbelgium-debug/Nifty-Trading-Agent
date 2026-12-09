import type { ScanResponse } from "./types.js";

const DAY_MS = 86_400_000;
// Intentionally finite. Official NSE circulars CMTR71775 and CMTR76941.
// Do not extrapolate into other months or include exchange mock sessions.
const CALENDAR_START = "2026-11-01";
const CALENDAR_END = "2026-12-31";
const CLOSED = new Set(["2026-11-10", "2026-11-24", "2026-12-25"]);
const SPECIAL_LIVE = new Set(["2026-11-08"]);

function weekday(day: Date) {
  return day.getUTCDay() >= 1 && day.getUTCDay() <= 5;
}

export function expectedNseCashSession(cronStartedAt: number) {
  const start = new Date(cronStartedAt);
  // 03:00–03:29 UTC = 08:30–08:59 IST, before NSE's normal pre-open.
  // Use invocation start, not the response time after upstream requests.
  if (!weekday(start) || start.getUTCHours() !== 3 || start.getUTCMinutes() >= 30) return null;
  const scanDate = start.toISOString().slice(0, 10);
  if (scanDate < CALENDAR_START || scanDate > CALENDAR_END) return null;
  for (let time = Date.parse(scanDate) - DAY_MS; ; time -= DAY_MS) {
    const day = new Date(time);
    const date = day.toISOString().slice(0, 10);
    if (date < CALENDAR_START) return null;
    if (SPECIAL_LIVE.has(date) || (weekday(day) && !CLOSED.has(date))) return date;
  }
}

function observedDate(value?: string | null) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? value : null;
}

type CashStatus = "MATCHES_EXPECTED" | "STALE" | "MIXED" | "UNVERIFIED";

export function summarizeNseCashCalendar(result: ScanResponse, cronStartedAt: number) {
  const expectedSessionDate = expectedNseCashSession(cronStartedAt);
  const cashRows = result.results.filter(row => row.action !== "ERROR" && row.action !== "INSUFFICIENT_DATA");
  const dates = [observedDate(result.market.sourceSessionDate), ...cashRows.map(row => observedDate(row.sourceSessionDate))];
  const missingDates = dates.filter(date => date === null).length;
  const olderDates = expectedSessionDate === null ? null : dates.filter(date => date !== null && date < expectedSessionDate).length;
  const newerDates = expectedSessionDate === null ? null : dates.filter(date => date !== null && date > expectedSessionDate).length;
  let status: CashStatus = "UNVERIFIED";
  if (expectedSessionDate !== null && result.market.regime !== "UNAVAILABLE" &&
      cashRows.length > 0 && missingDates === 0 && newerDates === 0 && olderDates !== null) {
    status = olderDates === 0 ? "MATCHES_EXPECTED" : olderDates === dates.length ? "STALE" : "MIXED";
  }
  return {
    status, expectedSessionDate, olderDates, newerDates, missingDates,
    // VIX date stays visible in sourceSessions but is not a cash-session input.
    scope: "NSE_CASH_INDEX_AND_USABLE_STOCKS" as const
  };
}

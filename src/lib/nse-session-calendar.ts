/**
 * NSE Capital Market daily-session calendar baseline.
 *
 * The weekday trading-holiday dates and Muhurat sessions below are taken from
 * NSE's year-specific Capital Market Segment trading-holiday circulars:
 * 2021 CMTR/46623, 2022 CMTR/50560, 2023 CMTR/54757,
 * 2024 CMTR/59722, 2025 CMTR/65587 and 2026 CMTR/71775.
 *
 * This is a versioned scheduled-calendar baseline, not a feed of ad-hoc
 * exchange notices. Subsequent exchange notices can add holidays or special
 * sessions; those amendments must be incorporated and regression-tested.
 */
export const NSE_CM_CALENDAR_VERSION = "nse-cm-scheduled-calendar-2021-2026-v3";

export const NSE_CM_CALENDAR_SOURCES = [
  "https://archives.nseindia.com/content/circulars/CMTR46623.pdf",
  "https://archives.nseindia.com/content/circulars/CMTR50560.pdf",
  "https://archives.nseindia.com/content/circulars/CMTR54757.pdf",
  "https://archives.nseindia.com/content/circulars/CMTR59722.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR65587.pdf",
  "https://archives.nseindia.com/content/circulars/CMTR71775.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR50050.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR54023.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR59124.pdf",
  "https://nsearchives.nseindia.com/content/circulars/MSD59999.pdf",
  "https://nsearchives.nseindia.com/content/circulars/MSD60677.pdf",
  "https://nsearchives.nseindia.com/content/circulars/MSD61893.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR65729.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR72349.pdf",
  "https://nsearchives.nseindia.com/content/circulars/CMTR72260.pdf"
] as const;

const TRADING_HOLIDAYS: Record<number, ReadonlySet<string>> = {
  2021: new Set([
    "2021-01-26", "2021-03-11", "2021-03-29", "2021-04-02",
    "2021-04-14", "2021-04-21", "2021-05-13", "2021-07-21",
    "2021-08-19", "2021-09-10", "2021-10-15", "2021-11-05",
    "2021-11-19"
  ]),
  2022: new Set([
    "2022-01-26", "2022-03-01", "2022-03-18", "2022-04-14",
    "2022-04-15", "2022-05-03", "2022-08-09", "2022-08-15",
    "2022-08-31", "2022-10-05", "2022-10-24", "2022-10-26",
    "2022-11-08"
  ]),
  2023: new Set([
    "2023-01-26", "2023-03-07", "2023-03-30", "2023-04-04",
    "2023-04-07", "2023-04-14", "2023-05-01", "2023-06-28",
    "2023-08-15", "2023-09-19", "2023-10-02", "2023-10-24",
    "2023-11-14", "2023-11-27", "2023-12-25"
  ]),
  2024: new Set([
    "2024-01-26", "2024-03-08", "2024-03-25", "2024-03-29",
    "2024-04-11", "2024-04-17", "2024-05-01", "2024-06-17",
    "2024-07-17", "2024-08-15", "2024-10-02", "2024-11-01",
    "2024-11-15", "2024-12-25"
  ]),
  2025: new Set([
    "2025-02-26", "2025-03-14", "2025-03-31", "2025-04-10",
    "2025-04-14", "2025-04-18", "2025-05-01", "2025-08-15",
    "2025-08-27", "2025-10-02", "2025-10-21", "2025-10-22",
    "2025-11-05", "2025-12-25"
  ]),
  2026: new Set([
    "2026-01-15", "2026-01-26", "2026-03-03", "2026-03-26", "2026-03-31",
    "2026-04-03", "2026-04-14", "2026-05-01", "2026-05-28",
    "2026-06-26", "2026-09-14", "2026-10-02", "2026-10-20",
    "2026-11-10", "2026-11-24", "2026-12-25"
  ])
};

const SPECIAL_SESSIONS = new Set([
  "2021-11-04",
  "2024-01-20",
  "2024-03-02",
  "2024-05-18",
  "2025-02-01",
  "2026-02-01",
  "2022-10-24",
  "2023-11-12",
  "2024-11-01",
  "2025-10-21",
  "2026-11-08"
]);

export type NseSessionCoverage = {
  calendarVersion: string;
  supported: boolean;
  status: "PASS" | "LIMITED" | "FAIL";
  expectedSessionCount: number;
  observedExpectedSessionCount: number;
  missingSessionCount: number;
  missingSessionDates: string[];
  unexpectedSessionDates: string[];
  note: string;
};

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function isWeekend(value: string): boolean {
  const day = new Date(value + "T00:00:00Z").getUTCDay();
  return day === 0 || day === 6;
}

function nextIsoDate(value: string): string {
  return new Date(Date.parse(value + "T00:00:00Z") + 86_400_000).toISOString().slice(0, 10);
}

function supportedCalendarRange(startDate: string, endDate: string): boolean {
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) return false;
  return Number(startDate.slice(0, 4)) >= 2021 && Number(endDate.slice(0, 4)) <= 2026;
}

export function expectedNseDailySessions(startDate: string, endDate: string): string[] {
  if (!supportedCalendarRange(startDate, endDate)) return [];
  const sessions: string[] = [];
  for (let date = startDate; date <= endDate; date = nextIsoDate(date)) {
    const year = Number(date.slice(0, 4));
    if (SPECIAL_SESSIONS.has(date)) {
      sessions.push(date);
      continue;
    }
    if (isWeekend(date) || TRADING_HOLIDAYS[year]?.has(date)) continue;
    sessions.push(date);
  }
  return sessions;
}

export function auditNseDailySessionCoverage(
  startDate: string,
  endDate: string,
  observedSessionDates: string[]
): NseSessionCoverage {
  const supported = supportedCalendarRange(startDate, endDate);
  if (!supported) {
    return {
      calendarVersion: NSE_CM_CALENDAR_VERSION,
      supported: false,
      status: "LIMITED",
      expectedSessionCount: 0,
      observedExpectedSessionCount: 0,
      missingSessionCount: 0,
      missingSessionDates: [],
      unexpectedSessionDates: [],
      note: "The bundled NSE Capital Market scheduled calendar covers 2021–2026 only; this date range needs a verified calendar update."
    };
  }

  const expected = expectedNseDailySessions(startDate, endDate);
  const expectedSet = new Set(expected);
  const observed = [...new Set(observedSessionDates)]
    .filter((date) => isValidIsoDate(date) && date >= startDate && date <= endDate)
    .sort();
  const observedSet = new Set(observed);
  const missingSessionDates = expected.filter((date) => !observedSet.has(date));
  const unexpectedSessionDates = observed.filter((date) => !expectedSet.has(date));
  const observedExpectedSessionCount = expected.length - missingSessionDates.length;
  const status = missingSessionDates.length > 0
    ? "FAIL"
    : unexpectedSessionDates.length > 0
      ? "LIMITED"
      : "PASS";

  return {
    calendarVersion: NSE_CM_CALENDAR_VERSION,
    supported: true,
    status,
    expectedSessionCount: expected.length,
    observedExpectedSessionCount,
    missingSessionCount: missingSessionDates.length,
    missingSessionDates,
    unexpectedSessionDates,
    note: "Scheduled weekday holidays and listed Muhurat sessions come from NSE Capital Market trading-holiday circulars. Ad-hoc closures or extraordinary sessions require an explicit calendar update."
  };
}

export function previousIsoDate(value: string): string | null {
  if (!isValidIsoDate(value)) return null;
  return new Date(Date.parse(value + "T00:00:00Z") - 86_400_000).toISOString().slice(0, 10);
}

import test from "node:test";
import assert from "node:assert/strict";
import {
  auditNseDailySessionCoverage,
  expectedNseDailySessions,
  NSE_CM_CALENDAR_VERSION,
  previousIsoDate
} from "../src/lib/nse-session-calendar.js";

test("2026 subsequent municipal election notice is included as a trading holiday", () => {
  assert.deepEqual(
    expectedNseDailySessions("2026-01-14", "2026-01-16"),
    ["2026-01-14", "2026-01-16"]
  );
});

test("documented weekend live sessions are included in the NSE calendar", () => {
  assert.deepEqual(expectedNseDailySessions("2024-01-19", "2024-01-22"), ["2024-01-19", "2024-01-20", "2024-01-22"]);
  assert.deepEqual(expectedNseDailySessions("2024-03-01", "2024-03-04"), ["2024-03-01", "2024-03-02", "2024-03-04"]);
  assert.deepEqual(expectedNseDailySessions("2024-05-17", "2024-05-20"), ["2024-05-17", "2024-05-18", "2024-05-20"]);
  assert.deepEqual(expectedNseDailySessions("2025-01-31", "2025-02-03"), ["2025-01-31", "2025-02-01", "2025-02-03"]);
  assert.deepEqual(expectedNseDailySessions("2026-01-30", "2026-02-02"), ["2026-01-30", "2026-02-01", "2026-02-02"]);
});

test("2021-2023 NSE Muhurat sessions include weekday and Sunday special sessions", () => {
  assert.deepEqual(expectedNseDailySessions("2021-11-03", "2021-11-05"), ["2021-11-03", "2021-11-04"]);
  assert.deepEqual(expectedNseDailySessions("2022-10-23", "2022-10-25"), ["2022-10-24", "2022-10-25"]);
  assert.deepEqual(expectedNseDailySessions("2023-11-11", "2023-11-14"), ["2023-11-12", "2023-11-13"]);
});

test("official NSE calendar excludes scheduled holidays and weekends but includes Muhurat sessions", () => {
  assert.deepEqual(
    expectedNseDailySessions("2026-11-06", "2026-11-11"),
    ["2026-11-06", "2026-11-08", "2026-11-09", "2026-11-11"]
  );
  assert.deepEqual(
    expectedNseDailySessions("2025-10-20", "2025-10-23"),
    ["2025-10-20", "2025-10-21", "2025-10-23"]
  );
});

test("NSE session audit fails when an expected index trading session is missing", () => {
  const report = auditNseDailySessionCoverage(
    "2026-11-06",
    "2026-11-11",
    ["2026-11-06", "2026-11-08", "2026-11-11"]
  );
  assert.equal(report.calendarVersion, NSE_CM_CALENDAR_VERSION);
  assert.equal(report.supported, true);
  assert.equal(report.status, "FAIL");
  assert.equal(report.expectedSessionCount, 4);
  assert.equal(report.observedExpectedSessionCount, 3);
  assert.equal(report.missingSessionCount, 1);
  assert.deepEqual(report.missingSessionDates, ["2026-11-09"]);
});

test("NSE session audit marks an unregistered weekend candle as limited, not a regular session", () => {
  const report = auditNseDailySessionCoverage(
    "2026-11-06",
    "2026-11-11",
    ["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-11"]
  );
  assert.equal(report.status, "LIMITED");
  assert.deepEqual(report.unexpectedSessionDates, ["2026-11-07"]);
});

test("calendar range outside bundled years is explicitly limited", () => {
  const report = auditNseDailySessionCoverage(
    "2020-12-30",
    "2021-01-05",
    ["2020-12-30", "2020-12-31", "2021-01-01", "2021-01-04", "2021-01-05"]
  );
  assert.equal(report.supported, false);
  assert.equal(report.status, "LIMITED");
});

test("previous ISO date helper handles year boundaries and invalid dates", () => {
  assert.equal(previousIsoDate("2026-01-01"), "2025-12-31");
  assert.equal(previousIsoDate("2026-02-30"), null);
});

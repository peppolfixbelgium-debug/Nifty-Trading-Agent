import test from "node:test";
import assert from "node:assert/strict";
import { reconstructPitMembership, type PitMembershipChange, type PitSourceReference } from "../src/lib/point-in-time-membership.js";

const baselineSource: PitSourceReference = {
  title: "Official current Nifty 50 constituents",
  url: "https://archives.nseindia.com/content/indices/ind_nifty50list.csv",
  publishedDate: "2024-01-10",
  sha256: "a".repeat(64)
};
const changeSource: PitSourceReference = {
  title: "NSE Indices replacement press release",
  url: "https://www.niftyindices.com/Press_Release/replacement_202401.pdf",
  publishedDate: "2024-01-02",
  sha256: "b".repeat(64)
};
function change(effectiveDate: string, action: "ADD" | "REMOVE", symbol: string): PitMembershipChange {
  return { indexId: "NIFTY_50", effectiveDate, action, symbol, source: changeSource };
}
function build(overrides: Partial<Parameters<typeof reconstructPitMembership>[0]> = {}) {
  return reconstructPitMembership({
    indexId: "NIFTY_50",
    requestedStartDate: "2024-01-01",
    requestedEndDate: "2024-01-10",
    sourceCoverageFrom: "2024-01-01",
    baseline: {
      indexId: "NIFTY_50",
      asOfDate: "2024-01-10",
      symbols: ["ABC"],
      source: baselineSource
    },
    changes: [
      change("2024-01-05", "ADD", "ABC"),
      change("2024-01-08", "REMOVE", "XYZ")
    ],
    ...overrides
  });
}

test("reconstructs point-in-time membership by reversing effective-date changes", () => {
  const result = build();
  assert.equal(result.status, "PASS");
  assert.deepEqual(result.snapshots.map((snapshot) => [snapshot.asOfDate, snapshot.symbols]), [
    ["2024-01-01", ["XYZ"]],
    ["2024-01-05", ["ABC", "XYZ"]],
    ["2024-01-08", ["ABC"]]
  ]);
  assert.deepEqual(result.intervals.map((item) => [item.symbol, item.validFrom, item.validTo]), [
    ["XYZ", "2024-01-01", "2024-01-05"],
    ["ABC", "2024-01-05", "2024-01-11"],
    ["XYZ", "2024-01-05", "2024-01-08"],
    ["ABC", "2024-01-08", "2024-01-11"]
  ]);
  assert.equal(result.provenanceStatus, "DECLARED_NOT_INDEPENDENTLY_VERIFIED");
  assert.equal(result.rankingEligible, false);
});

test("fails when an ADD cannot be reversed from the later constituent snapshot", () => {
  const result = build({
    changes: [change("2024-01-05", "ADD", "MISSING")]
  });
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "CHANGE_CONTRADICTION"));
});

test("fails when a REMOVE symbol is already present in the later snapshot", () => {
  const result = build({
    changes: [change("2024-01-05", "REMOVE", "ABC")]
  });
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "CHANGE_CONTRADICTION"));
});

test("fails duplicate and conflicting index/symbol/effective-date change rows", () => {
  const duplicate = build({ changes: [change("2024-01-05", "ADD", "ABC"), change("2024-01-05", "ADD", "ABC")] });
  assert.equal(duplicate.status, "FAIL");
  assert.ok(duplicate.issues.some((issue) => issue.code === "DUPLICATE_CHANGE"));
  const conflict = build({ changes: [change("2024-01-05", "ADD", "ABC"), change("2024-01-05", "REMOVE", "ABC")] });
  assert.equal(conflict.status, "FAIL");
  assert.ok(conflict.issues.some((issue) => issue.code === "CONFLICTING_CHANGE"));
});

test("fails if baseline or event provenance is not an official HTTPS NSE source with a checksum", () => {
  const result = build({
    baseline: {
      indexId: "NIFTY_50",
      asOfDate: "2024-01-10",
      symbols: ["ABC"],
      source: { ...baselineSource, url: "https://example.com/current.csv" }
    }
  });
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "UNTRUSTED_SOURCE"));
});

test("returns LIMITED and emits no unsupported membership prefix before declared coverage", () => {
  const result = build({ sourceCoverageFrom: "2024-01-06" });
  assert.equal(result.status, "LIMITED");
  assert.equal(result.reconstructedPeriod.startDate, "2024-01-06");
  assert.ok(result.issues.some((issue) => issue.code === "COVERAGE_GAP"));
  assert.equal(result.snapshots.some((snapshot) => snapshot.asOfDate < "2024-01-06"), false);
});

test("fails when requested period extends beyond the baseline snapshot", () => {
  const result = build({ requestedEndDate: "2024-01-11" });
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_DATE"));
});

test("fixed index cardinality is checked at every reconstructed date", () => {
  const result = build({ targetSize: 2 });
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "CARDINALITY_MISMATCH"));
});

test("future announced changes are not applied before their effective date", () => {
  const result = build({
    changes: [
      change("2024-01-05", "ADD", "ABC"),
      change("2024-01-08", "REMOVE", "XYZ"),
      change("2024-01-12", "ADD", "FUTURE")
    ]
  });
  assert.equal(result.status, "LIMITED");
  assert.ok(result.issues.some((issue) => issue.code === "FUTURE_CHANGE_IGNORED"));
  assert.equal(result.snapshots.some((snapshot) => snapshot.symbols.includes("FUTURE")), false);
});

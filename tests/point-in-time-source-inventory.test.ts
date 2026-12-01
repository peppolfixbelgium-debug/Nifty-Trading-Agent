import test from "node:test";
import assert from "node:assert/strict";
import {
  parsePitSourceInventoryCsv,
  type PitSourceInventoryResult
} from "../src/lib/point-in-time-source-inventory.js";
import type { PitMembershipChange } from "../src/lib/point-in-time-membership.js";
import type { PitSourceFileHash } from "../src/lib/point-in-time-membership-csv.js";

const sources: PitSourceFileHash[] = [
  { name: "replacement.pdf", sha256: "a".repeat(64) },
  { name: "review-no-change.pdf", sha256: "b".repeat(64) }
];
const changes: PitMembershipChange[] = [{
  indexId: "NIFTY_50",
  effectiveDate: "2024-01-05",
  action: "ADD",
  symbol: "ABC",
  source: {
    title: "January replacement",
    url: "https://www.niftyindices.com/Press_Release/replacement.pdf",
    publishedDate: "2024-01-02",
    sha256: "a".repeat(64)
  }
}];
const header = "SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE,REVIEW_STATUS,EVENT_IMPACT,REVIEW_NOTES";

function csv(rows: string[]) {
  return [header, ...rows].join("\n");
}

test("passes when every uploaded circular has a reviewed inventory entry and event mapping agrees", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02,REVIEWED,MEMBERSHIP_CHANGE,Transcribed into one ADD row",
    "review-no-change.pdf,Index review notice,https://archives.nseindia.com/content/indices/review.pdf,2024-01-03,REVIEWED,NO_MEMBERSHIP_CHANGE,Reviewed; no constituent changes"
  ]), sources, changes);
  assert.equal(result.status, "PASS");
  assert.equal(result.coverageStatus, "PASS");
  assert.equal(result.sourceCount, 2);
  assert.equal(result.reviewedCount, 2);
  assert.equal(result.membershipChangeSourceCount, 1);
  assert.equal(result.noChangeSourceCount, 1);
  assert.deepEqual(result.issues, []);
});

test("fails if a source marked as a membership change has no linked ADD/REMOVE event", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02,REVIEWED,MEMBERSHIP_CHANGE,Notice not transcribed"
  ]), [sources[0]!], []);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "MISSING_EVENT_ROWS"));
});

test("fails if an event ledger links to a source classified as no membership change", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02,REVIEWED,NO_MEMBERSHIP_CHANGE,No change asserted"
  ]), [sources[0]!], changes);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "UNEXPECTED_EVENT_ROWS"));
});

test("fails when any uploaded circular is omitted from the source inventory", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02,REVIEWED,MEMBERSHIP_CHANGE,Transcribed"
  ]), sources, changes);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "SOURCE_NOT_IN_INVENTORY"));
});

test("keeps the source review coverage LIMITED while any listed source remains pending", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02,REVIEWED,MEMBERSHIP_CHANGE,Transcribed",
    "review-no-change.pdf,Index review notice,https://archives.nseindia.com/content/indices/review.pdf,2024-01-03,PENDING,NO_MEMBERSHIP_CHANGE,Awaiting review"
  ]), sources, changes);
  assert.equal(result.status, "LIMITED");
  assert.equal(result.pendingCount, 1);
  assert.ok(result.issues.some((issue) => issue.code === "SOURCE_REVIEW_PENDING"));
});

test("rejects untrusted URLs, invalid dates, duplicate inventory source rows and invalid impact labels", () => {
  const result = parsePitSourceInventoryCsv(csv([
    "replacement.pdf,January replacement,https://example.com/a.pdf,2024-02-31,REVIEWED,NO_MEMBERSHIP_CHANGE,No change",
    "replacement.pdf,Duplicate row,https://www.niftyindices.com/a.pdf,2024-01-02,REVIEWED,NO_MEMBERSHIP_CHANGE,Duplicate"
  ]), [sources[0]!], []);
  assert.equal(result.status, "FAIL");
  assert.ok(result.issues.some((issue) => issue.code === "UNTRUSTED_SOURCE_URL"));
  assert.ok(result.issues.some((issue) => issue.code === "INVALID_PUBLISHED_DATE"));
  assert.ok(result.issues.some((issue) => issue.code === "DUPLICATE_INVENTORY_SOURCE"));
});

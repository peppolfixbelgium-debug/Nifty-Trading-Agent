import test from "node:test";
import assert from "node:assert/strict";
import { buildPitMembershipRun } from "../src/lib/point-in-time-membership-runner.js";

const baselineCsv = [
  "Company Name,Industry,Symbol,Series,ISIN Code",
  "Alpha,Technology,ABC,EQ,INE000A01001",
  "Beta,Finance,XYZ,EQ,INE000B01001"
].join("\n");
const ledgerCsv = [
  "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
  "NIFTY_50,2024-01-05,ADD,XYZ,notice.pdf,Official replacement notice,https://www.niftyindices.com/Press_Release/replacement.pdf,2024-01-02"
].join("\n");
const config = {
  indexId: "NIFTY_50",
  targetSize: null,
  requestedStartDate: "2024-01-01",
  requestedEndDate: "2024-01-10",
  sourceCoverageFrom: "2024-01-01",
  baselineDate: "2024-01-10",
  baselineTitle: "Official current constituents",
  baselineUrl: "https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv",
  baselinePublishedDate: "2024-01-10"
};

test("hashes baseline and circular bytes, parses ledger rows and builds a ranking-locked result", async () => {
  const output = await buildPitMembershipRun({
    config,
    baselineFile: { name: "baseline.csv", blob: new Blob([baselineCsv]), lastModified: 1, mimeType: "text/csv" },
    ledgerFile: { name: "events.csv", blob: new Blob([ledgerCsv]), lastModified: 2, mimeType: "text/csv" },
    sourceDocuments: [{ name: "notice.pdf", blob: new Blob(["official circular bytes"]), lastModified: 3, mimeType: "application/pdf" }]
  });
  assert.equal(output.result?.status, "PASS");
  assert.equal(output.baselineSymbols.length, 2);
  assert.equal(output.acceptedEventRows, 1);
  assert.equal(output.result?.rankingEligible, false);
  assert.equal(output.result?.sources.length, 2);
  assert.equal(output.result?.snapshots[0]?.symbols.includes("XYZ"), false, "ADD becomes effective only on its effective date");
});

test("blocks reconstruction if event ledger references a circular that was not uploaded", async () => {
  const output = await buildPitMembershipRun({
    config,
    baselineFile: { name: "baseline.csv", blob: new Blob([baselineCsv]), lastModified: 1, mimeType: "text/csv" },
    ledgerFile: { name: "events.csv", blob: new Blob([ledgerCsv.replace("notice.pdf", "missing.pdf")]), lastModified: 2, mimeType: "text/csv" },
    sourceDocuments: [{ name: "notice.pdf", blob: new Blob(["official circular bytes"]), lastModified: 3, mimeType: "application/pdf" }]
  });
  assert.equal(output.result, null);
  assert.ok(output.csvIssues.some((issue) => issue.code === "SOURCE_DOCUMENT_NOT_UPLOADED"));
});

test("marks the reconstruction LIMITED when an uploaded circular is not referenced", async () => {
  const output = await buildPitMembershipRun({
    config,
    baselineFile: { name: "baseline.csv", blob: new Blob([baselineCsv]), lastModified: 1, mimeType: "text/csv" },
    ledgerFile: { name: "events.csv", blob: new Blob([ledgerCsv]), lastModified: 2, mimeType: "text/csv" },
    sourceDocuments: [
      { name: "notice.pdf", blob: new Blob(["official circular bytes"]), lastModified: 3, mimeType: "application/pdf" },
      { name: "unreferenced-notice.pdf", blob: new Blob(["second official circular"]), lastModified: 4, mimeType: "application/pdf" }
    ]
  });
  assert.equal(output.result?.status, "LIMITED");
  assert.ok(output.csvIssues.some((issue) => issue.code === "UNREFERENCED_SOURCE_DOCUMENT"));
  assert.equal(output.result?.rankingEligible, false);
});

test("rejects duplicate filenames across baseline, ledger and circular source roles", async () => {
  await assert.rejects(() => buildPitMembershipRun({
    config,
    baselineFile: { name: "same.csv", blob: new Blob([baselineCsv]), lastModified: 1, mimeType: "text/csv" },
    ledgerFile: { name: "same.csv", blob: new Blob([ledgerCsv]), lastModified: 2, mimeType: "text/csv" },
    sourceDocuments: [{ name: "notice.pdf", blob: new Blob(["official circular bytes"]), lastModified: 3, mimeType: "application/pdf" }]
  }), /filenames must all be non-empty and unique/);
});

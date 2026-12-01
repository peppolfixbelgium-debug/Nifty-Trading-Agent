import {
  parsePitBaselineCsv,
  parsePitChangeLedgerCsv,
  type PitCsvIssue
} from "./point-in-time-membership-csv.js";
import {
  reconstructPitMembership,
  type PitMembershipBuildResult,
  type PitSourceReference
} from "./point-in-time-membership.js";
import { sha256Hex } from "./nse-bhavcopy-archive-store.js";

export type PitMembershipRunConfig = {
  indexId: string;
  targetSize: number | null;
  requestedStartDate: string;
  requestedEndDate: string;
  sourceCoverageFrom: string;
  baselineDate: string;
  baselineTitle: string;
  baselineUrl: string;
  baselinePublishedDate: string | null;
};

export type PitEvidenceFileLike = {
  name: string;
  blob: Blob;
  lastModified: number;
  mimeType: string;
};

export type PitMembershipRunOutput = {
  result: PitMembershipBuildResult | null;
  csvIssues: PitCsvIssue[];
  baselineSymbols: string[];
  acceptedEventRows: number;
};

export async function buildPitMembershipRun(input: {
  config: PitMembershipRunConfig;
  baselineFile: PitEvidenceFileLike;
  ledgerFile: PitEvidenceFileLike;
  sourceDocuments: PitEvidenceFileLike[];
}): Promise<PitMembershipRunOutput> {
  const sourceNames = [
    input.baselineFile.name,
    input.ledgerFile.name,
    ...input.sourceDocuments.map((file) => file.name)
  ].map((name) => name.trim().toLowerCase());
  if (sourceNames.some((name) => !name) || new Set(sourceNames).size !== sourceNames.length) {
    throw new Error("Baseline, event-ledger and circular source filenames must all be non-empty and unique.");
  }
  const [baselineCsv, ledgerCsv, baselineHash, sourceHashes] = await Promise.all([
    input.baselineFile.blob.text(),
    input.ledgerFile.blob.text(),
    sha256Hex(input.baselineFile.blob),
    Promise.all(input.sourceDocuments.map(async (file) => ({
      name: file.name,
      sha256: await sha256Hex(file.blob)
    })))
  ]);
  const baselineParsed = parsePitBaselineCsv(baselineCsv);
  const ledgerParsed = parsePitChangeLedgerCsv(ledgerCsv, sourceHashes);
  const csvIssues = [...baselineParsed.issues, ...ledgerParsed.issues];
  if (csvIssues.some((issue) => issue.severity === "ERROR")) {
    return {
      result: null,
      csvIssues,
      baselineSymbols: baselineParsed.symbols,
      acceptedEventRows: ledgerParsed.acceptedRows
    };
  }

  const baselineSource: PitSourceReference = {
    title: input.config.baselineTitle.trim(),
    url: input.config.baselineUrl.trim(),
    publishedDate: input.config.baselinePublishedDate,
    sha256: baselineHash
  };
  const result = reconstructPitMembership({
    indexId: input.config.indexId,
    requestedStartDate: input.config.requestedStartDate,
    requestedEndDate: input.config.requestedEndDate,
    sourceCoverageFrom: input.config.sourceCoverageFrom,
    targetSize: input.config.targetSize,
    baseline: {
      indexId: input.config.indexId,
      asOfDate: input.config.baselineDate,
      symbols: baselineParsed.symbols,
      source: baselineSource
    },
    changes: ledgerParsed.changes
  });
  // Unreferenced official circulars are a source-completeness warning.
  // Keep the reconstruction visible for review, but do not label it a clean PASS.
  if (csvIssues.some((issue) => issue.severity === "WARNING") && result.status === "PASS") {
    result.status = "LIMITED";
  }
  return {
    result,
    csvIssues,
    baselineSymbols: baselineParsed.symbols,
    acceptedEventRows: ledgerParsed.acceptedRows
  };
}

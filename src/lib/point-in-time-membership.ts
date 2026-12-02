export type PitMembershipAction = "ADD" | "REMOVE";

export type PitSourceReference = {
  title: string;
  url: string;
  publishedDate: string | null;
  sha256: string;
};

export type PitBaselineSnapshot = {
  indexId: string;
  asOfDate: string;
  symbols: string[];
  source: PitSourceReference;
};

export type PitMembershipChange = {
  indexId: string;
  effectiveDate: string;
  action: PitMembershipAction;
  symbol: string;
  source: PitSourceReference;
};

export type PitMembershipIssue = {
  code:
    | "INVALID_DATE"
    | "INVALID_INDEX"
    | "INVALID_SYMBOL"
    | "DUPLICATE_BASELINE_SYMBOL"
    | "UNTRUSTED_SOURCE"
    | "INVALID_SOURCE_CHECKSUM"
    | "DUPLICATE_CHANGE"
    | "CONFLICTING_CHANGE"
    | "CHANGE_INDEX_MISMATCH"
    | "CHANGE_AFTER_BASELINE"
    | "CHANGE_CONTRADICTION"
    | "CARDINALITY_MISMATCH"
    | "COVERAGE_GAP"
    | "FUTURE_CHANGE_IGNORED";
  message: string;
  severity: "WARNING" | "ERROR";
  date: string | null;
};

export type PitMembershipInterval = {
  indexId: string;
  symbol: string;
  validFrom: string;
  validTo: string;
};

export type PitMembershipSnapshot = {
  indexId: string;
  asOfDate: string;
  symbols: string[];
  memberCount: number;
};

export type PitMembershipBuildResult = {
  status: "PASS" | "LIMITED" | "FAIL";
  indexId: string;
  requestedPeriod: { startDate: string; endDate: string };
  reconstructedPeriod: { startDate: string; endDate: string };
  baselineAsOfDate: string;
  sourceCoverageFrom: string;
  targetSize: number | null;
  snapshots: PitMembershipSnapshot[];
  intervals: PitMembershipInterval[];
  sources: PitSourceReference[];
  issues: PitMembershipIssue[];
  provenanceStatus: "DECLARED_NOT_INDEPENDENTLY_VERIFIED";
  rankingEligible: false;
  rankingEligibilityReasons: string[];
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const SYMBOL = /^[A-Z0-9&.\-]+$/;
const SHA256 = /^[a-f0-9]{64}$/i;
const OFFICIAL_DOMAINS = ["niftyindices.com", "nseindia.com"];

function isIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isOfficialUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return OFFICIAL_DOMAINS.some((domain) => host === domain || host.endsWith("." + domain));
  } catch {
    return false;
  }
}

function addSource(sources: Map<string, PitSourceReference>, source: PitSourceReference) {
  sources.set(source.url + "|" + source.sha256.toLowerCase(), {
    ...source,
    sha256: source.sha256.toLowerCase()
  });
}

function validateSource(source: PitSourceReference, label: string, issues: PitMembershipIssue[], date: string | null) {
  if (!isOfficialUrl(source.url)) {
    issues.push({
      code: "UNTRUSTED_SOURCE",
      severity: "ERROR",
      date,
      message: label + " must reference an HTTPS NSE Indices / NSE official URL."
    });
  }
  if (!SHA256.test(source.sha256)) {
    issues.push({
      code: "INVALID_SOURCE_CHECKSUM",
      severity: "ERROR",
      date,
      message: label + " must carry the SHA-256 checksum of the original source document."
    });
  }
}

/**
 * Reconstruct an index's membership timeline by reversing documented changes
 * from an official dated constituent snapshot.
 *
 * Events are effective-date inclusive. An ADD is present on its effective date;
 * a REMOVE is absent on its effective date. Output intervals use [validFrom,
 * validTo) semantics. This module validates supplied evidence structure; it
 * cannot prove the supplied source set is exhaustive or publisher-authentic.
 */
export function reconstructPitMembership(input: {
  indexId: string;
  requestedStartDate: string;
  requestedEndDate: string;
  sourceCoverageFrom: string;
  baseline: PitBaselineSnapshot;
  changes: readonly PitMembershipChange[];
  targetSize?: number | null;
}): PitMembershipBuildResult {
  const issues: PitMembershipIssue[] = [];
  const sources = new Map<string, PitSourceReference>();
  const indexId = input.indexId.trim().toUpperCase();
  const baseline = input.baseline;
  const targetSize = input.targetSize ?? null;
  const sourceCoverageFrom = input.sourceCoverageFrom;

  for (const [label, value] of [
    ["requested start date", input.requestedStartDate],
    ["requested end date", input.requestedEndDate],
    ["source coverage start date", input.sourceCoverageFrom],
    ["baseline date", baseline.asOfDate]
  ] as const) {
    if (!isIsoDate(value)) {
      issues.push({ code: "INVALID_DATE", severity: "ERROR", date: null, message: "Invalid " + label + ": " + value + "." });
    }
  }

  if (!indexId || !/^[A-Z0-9_\-]+$/.test(indexId) || baseline.indexId.trim().toUpperCase() !== indexId) {
    issues.push({ code: "INVALID_INDEX", severity: "ERROR", date: null, message: "Index ID must be stable and must match the baseline index ID." });
  }
  if (isIsoDate(input.requestedStartDate) && isIsoDate(input.requestedEndDate) &&
      input.requestedStartDate > input.requestedEndDate) {
    issues.push({ code: "INVALID_DATE", severity: "ERROR", date: null, message: "Requested period starts after it ends." });
  }
  if (isIsoDate(baseline.asOfDate) && isIsoDate(input.requestedEndDate) &&
      input.requestedEndDate > baseline.asOfDate) {
    issues.push({ code: "INVALID_DATE", severity: "ERROR", date: null, message: "Requested end date is after the baseline snapshot date." });
  }
  if (baseline.symbols.length === 0) {
    issues.push({ code: "INVALID_SYMBOL", severity: "ERROR", date: baseline.asOfDate, message: "Baseline snapshot must contain at least one constituent." });
  }
  if (isIsoDate(sourceCoverageFrom) && isIsoDate(baseline.asOfDate) && sourceCoverageFrom > baseline.asOfDate) {
    issues.push({ code: "INVALID_DATE", severity: "ERROR", date: sourceCoverageFrom, message: "Source coverage start is after the baseline snapshot date." });
  }
  if (targetSize !== null && (!Number.isInteger(targetSize) || targetSize <= 0)) {
    issues.push({ code: "CARDINALITY_MISMATCH", severity: "ERROR", date: baseline.asOfDate, message: "Target size must be a positive integer when supplied." });
  }

  validateSource(baseline.source, "Baseline snapshot", issues, baseline.asOfDate);
  if (isIsoDate(baseline.asOfDate)) addSource(sources, baseline.source);

  const baselineSymbols = new Set<string>();
  for (const rawSymbol of baseline.symbols) {
    const symbol = rawSymbol.trim().toUpperCase();
    if (!SYMBOL.test(symbol)) {
      issues.push({ code: "INVALID_SYMBOL", severity: "ERROR", date: baseline.asOfDate, message: "Baseline contains an invalid symbol: " + rawSymbol + "." });
      continue;
    }
    if (baselineSymbols.has(symbol)) {
      issues.push({ code: "DUPLICATE_BASELINE_SYMBOL", severity: "ERROR", date: baseline.asOfDate, message: "Baseline contains duplicate symbol " + symbol + "." });
    }
    baselineSymbols.add(symbol);
  }

  const eventKeys = new Set<string>();
  const actionsByDate = new Map<string, Map<string, PitMembershipAction>>();
  const validChanges: PitMembershipChange[] = [];
  for (const change of input.changes) {
    const date = change.effectiveDate;
    const symbol = change.symbol.trim().toUpperCase();
    if (!isIsoDate(date)) {
      issues.push({ code: "INVALID_DATE", severity: "ERROR", date: null, message: "Change for " + symbol + " has an invalid effective date." });
      continue;
    }
    if (change.indexId.trim().toUpperCase() !== indexId) {
      issues.push({ code: "CHANGE_INDEX_MISMATCH", severity: "ERROR", date, message: "Change for " + symbol + " belongs to index " + change.indexId + ", not " + indexId + "." });
      continue;
    }
    if (!SYMBOL.test(symbol)) {
      issues.push({ code: "INVALID_SYMBOL", severity: "ERROR", date, message: "Change contains an invalid symbol: " + change.symbol + "." });
      continue;
    }
    validateSource(change.source, "Change source for " + symbol, issues, date);
    if (change.source.publishedDate !== null && !isIsoDate(change.source.publishedDate)) {
      issues.push({ code: "INVALID_DATE", severity: "ERROR", date, message: "Source publication date is invalid for " + symbol + "." });
    }
    if (!SHA256.test(change.source.sha256) || !isOfficialUrl(change.source.url)) continue;
    addSource(sources, change.source);

    const key = date + "|" + symbol;
    const existingAction = actionsByDate.get(date)?.get(symbol);
    if (existingAction && existingAction !== change.action) {
      issues.push({ code: "CONFLICTING_CHANGE", severity: "ERROR", date, message: symbol + " is both added and removed on " + date + "." });
      continue;
    }
    if (eventKeys.has(key)) {
      issues.push({ code: "DUPLICATE_CHANGE", severity: "ERROR", date, message: "Duplicate " + change.action + " row for " + symbol + " on " + date + "." });
      continue;
    }
    eventKeys.add(key);
    const dateActions = actionsByDate.get(date) ?? new Map<string, PitMembershipAction>();
    dateActions.set(symbol, change.action);
    actionsByDate.set(date, dateActions);

    if (date > baseline.asOfDate) {
      issues.push({ code: "FUTURE_CHANGE_IGNORED", severity: "WARNING", date, message: "Future announced change for " + symbol + " is excluded until it is effective and a matching baseline exists." });
      continue;
    }
    validChanges.push({ ...change, symbol });
  }

  const coverageGap = isIsoDate(sourceCoverageFrom) && isIsoDate(input.requestedStartDate) &&
    input.requestedStartDate < sourceCoverageFrom;
  if (coverageGap) {
    issues.push({
      code: "COVERAGE_GAP",
      severity: "WARNING",
      date: sourceCoverageFrom,
      message: "Requested history begins before the declared complete source-event coverage. No membership intervals are emitted for the unsupported prefix."
    });
  }

  const requestedStart = isIsoDate(input.requestedStartDate) ? input.requestedStartDate : input.requestedEndDate;
  const requestedEnd = isIsoDate(input.requestedEndDate) ? input.requestedEndDate : input.requestedStartDate;
  const reconstructedStart = isIsoDate(sourceCoverageFrom) && requestedStart < sourceCoverageFrom
    ? sourceCoverageFrom
    : requestedStart;
  const usablePeriod = isIsoDate(reconstructedStart) && isIsoDate(requestedEnd) &&
    reconstructedStart <= requestedEnd && requestedEnd <= baseline.asOfDate;

  let snapshots: PitMembershipSnapshot[] = [];
  let intervals: PitMembershipInterval[] = [];

  if (usablePeriod && baselineSymbols.size > 0) {
    const eventDates = [...new Set(validChanges
      .map((change) => change.effectiveDate)
      .filter((date) => date > reconstructedStart && date <= requestedEnd))]
      .sort();
    const boundaries = [reconstructedStart, ...eventDates];
    const endExclusive = new Date(requestedEnd + "T00:00:00Z");
    endExclusive.setUTCDate(endExclusive.getUTCDate() + 1);
    const finalBoundary = endExclusive.toISOString().slice(0, 10);

    snapshots = boundaries.map((date) => {
      const members = new Set(baselineSymbols);
      const reverseDates = [...new Set(validChanges
        .map((change) => change.effectiveDate)
        .filter((effectiveDate) => effectiveDate > date && effectiveDate <= baseline.asOfDate))]
        .sort((a, b) => b.localeCompare(a));
      for (const effectiveDate of reverseDates) {
        const dailyChanges = validChanges.filter((change) => change.effectiveDate === effectiveDate);
        for (const change of dailyChanges) {
          if (change.action === "ADD") {
            if (!members.delete(change.symbol)) {
              issues.push({
                code: "CHANGE_CONTRADICTION",
                severity: "ERROR",
                date: effectiveDate,
                message: "Cannot reverse ADD of " + change.symbol + ": symbol is absent in the later membership state."
              });
            }
          } else if (members.has(change.symbol)) {
            issues.push({
              code: "CHANGE_CONTRADICTION",
              severity: "ERROR",
              date: effectiveDate,
              message: "Cannot reverse REMOVE of " + change.symbol + ": symbol is already present in the later membership state."
            });
          } else {
            members.add(change.symbol);
          }
        }
      }
      const symbols = [...members].sort();
      if (targetSize !== null && Number.isInteger(targetSize) && symbols.length !== targetSize) {
        issues.push({
          code: "CARDINALITY_MISMATCH",
          severity: "ERROR",
          date,
          message: "Reconstructed membership has " + symbols.length + " symbols; expected " + targetSize + "."
        });
      }
      return { indexId, asOfDate: date, symbols, memberCount: symbols.length };
    });

    const rawIntervals = snapshots.flatMap((snapshot, index) => {
      const validTo = boundaries[index + 1] ?? finalBoundary;
      return snapshot.symbols.map((symbol) => ({
        indexId,
        symbol,
        validFrom: snapshot.asOfDate,
        validTo
      }));
    });
    // Coalesce adjacent slices for a constituent whose membership never changed.
    // The snapshots can have multiple event dates for other names while this
    // constituent remains present; those boundaries must not split its interval.
    const bySymbol = new Map<string, PitMembershipInterval[]>();
    for (const interval of rawIntervals) {
      const symbolIntervals = bySymbol.get(interval.symbol) ?? [];
      const previous = symbolIntervals[symbolIntervals.length - 1];
      if (previous && previous.validTo === interval.validFrom) {
        previous.validTo = interval.validTo;
      } else {
        symbolIntervals.push({ ...interval });
      }
      bySymbol.set(interval.symbol, symbolIntervals);
    }
    intervals = [...bySymbol.values()].flat()
      .sort((a, b) => a.symbol.localeCompare(b.symbol) || a.validFrom.localeCompare(b.validFrom));
  }

  const hasErrors = issues.some((issue) => issue.severity === "ERROR");
  const hasWarnings = issues.some((issue) => issue.severity === "WARNING");
  const status = hasErrors ? "FAIL" : hasWarnings || !usablePeriod ? "LIMITED" : "PASS";

  return {
    status,
    indexId,
    requestedPeriod: { startDate: input.requestedStartDate, endDate: input.requestedEndDate },
    reconstructedPeriod: { startDate: reconstructedStart, endDate: requestedEnd },
    baselineAsOfDate: baseline.asOfDate,
    sourceCoverageFrom,
    targetSize,
    snapshots,
    intervals,
    sources: [...sources.values()].sort((a, b) => a.url.localeCompare(b.url)),
    issues,
    provenanceStatus: "DECLARED_NOT_INDEPENDENTLY_VERIFIED",
    rankingEligible: false,
    rankingEligibilityReasons: [
      "The event ledger's completeness must be independently reconciled against every official NSE Indices press release / circular in the requested period.",
      "Every source document's file bytes and SHA-256 must be retained in the source archive; a URL and declared checksum alone do not authenticate a publisher document.",
      "Historical stock-price coverage for removed, suspended and delisted securities, plus corporate-action and symbol-continuity treatment, is not part of this membership reconstruction."
    ]
  };
}

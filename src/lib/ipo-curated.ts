// Curated IPO facts extracted by hand from the abridged prospectus / RHP
// summary. Facts only, with provenance. Never verbatim prospectus prose,
// never unattended scraping: every record names its source document and the
// date it was verified by a human.
export type IpoPeriod = {
  label: string; // "FY24" | "FY26" | "H1 FY27" | "Q1 FY27"
  kind: "year" | "stub";
  revenueCr: number | null;
  ebitdaCr: number | null;
  patCr: number | null;
  epsBasic: number | null;
  epsDiluted: number | null;
  netWorthCr: number | null;
  borrowingsCr: number | null;
  ronwPct: number | null;
  navPerShare: number | null;
  operatingCashFlowCr: number | null;
};
export type CuratedIpo = {
  slug: string;
  documentLabel: string; // e.g. "Abridged prospectus filed with SEBI"
  documentDate: string; // ISO date of RHP/abridged prospectus
  sourceUrl: string; // official filing page (SEBI/exchange) where known
  verifiedOn: string; // ISO date a human checked the figures
  faceValue: number | null;
  lotSize: number | null;
  priceLow: number | null;
  priceHigh: number | null;
  registrar: string | null;
  businessOneLiner: string;
  promoters: string[];
  promoterHoldingPrePct: number | null;
  promoterHoldingPostPct: number | null;
  strengths: string[];
  risks: string[];
  periods: IpoPeriod[];
};
const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export function validateCuratedIpo(c: CuratedIpo): string[] {
  const errors: string[] = [];
  if (!/^[a-z0-9][a-z0-9-]{0,149}$/.test(c.slug)) errors.push("slug");
  if (!/^https:\/\//.test(c.sourceUrl)) errors.push("sourceUrl must be https");
  if (!c.documentLabel || !c.businessOneLiner) errors.push("labels");
  if (c.periods.length < 2) errors.push("need at least two periods");
  const years = c.periods.filter((p) => p.kind === "year");
  if (years.length < 2) errors.push("need at least two full years");
  for (const p of c.periods) {
    for (const v of [p.revenueCr, p.ebitdaCr, p.patCr, p.epsBasic, p.epsDiluted, p.netWorthCr, p.borrowingsCr, p.ronwPct, p.navPerShare, p.operatingCashFlowCr]) {
      if (v !== null && !finite(v)) errors.push(`non-finite in ${p.label}`);
    }
    if (p.revenueCr !== null && p.revenueCr < 0) errors.push(`negative revenue ${p.label}`);
  }
  if (c.priceLow !== null && c.priceHigh !== null && c.priceLow > c.priceHigh) errors.push("price band");
  return errors;
}
export const growthPct = (now: number | null, before: number | null): number | null =>
  now === null || before === null || before === 0 ? null : ((now - before) / Math.abs(before)) * 100;
export const marginPct = (part: number | null, revenue: number | null): number | null =>
  part === null || revenue === null || revenue === 0 ? null : (part / revenue) * 100;
export function latestYear(c: CuratedIpo): IpoPeriod | null {
  const years = c.periods.filter((p) => p.kind === "year");
  return years.length ? years[years.length - 1] : null;
}
// Derived, labelled as such in the UI. Null when EPS is missing or negative
// (a P/E on losses is not meaningful and is never shown as a number).
export function derivedPe(c: CuratedIpo): number | null {
  const y = latestYear(c);
  const eps = y?.epsDiluted ?? y?.epsBasic ?? null;
  if (!y || eps === null || eps <= 0 || c.priceHigh === null) return null;
  return c.priceHigh / eps;
}
export function debtToEquity(p: IpoPeriod): number | null {
  if (p.borrowingsCr === null || p.netWorthCr === null || p.netWorthCr <= 0) return null;
  return p.borrowingsCr / p.netWorthCr;
}
export type ApplicationRow = { category: string; minLots: number; maxLots: number | null; minAmount: number; maxAmount: number | null; note: string };
// SEBI category amount bands applied to the issue's lot value at the upper
// band. Arithmetic only; the offer document's reservation table governs.
export function applicationTable(c: CuratedIpo, board: string): ApplicationRow[] {
  if (c.lotSize === null || c.priceHigh === null) return [];
  const lotValue = c.lotSize * c.priceHigh;
  const lotsFor = (amount: number) => Math.floor(amount / lotValue);
  if (board === "sme") {
    return [
      { category: "Retail (SME minimum 2 lots)", minLots: 2, maxLots: null, minAmount: 2 * lotValue, maxAmount: null, note: "SME retail applications start at two lots; check the offer document for category caps." },
      { category: "Non-institutional", minLots: 2, maxLots: null, minAmount: 2 * lotValue, maxAmount: null, note: "Category reservation and caps are in the offer document." },
    ];
  }
  const retailMax = Math.max(1, lotsFor(199999));
  const sNiiMin = retailMax + 1;
  const sNiiMax = Math.max(sNiiMin, lotsFor(1000000));
  const bNiiMin = sNiiMax + 1;
  return [
    { category: "Retail (up to ₹2 lakh)", minLots: 1, maxLots: retailMax, minAmount: lotValue, maxAmount: retailMax * lotValue, note: "One lot is the usual retail application; more lots do not improve lottery odds." },
    { category: "Small NII (₹2–10 lakh)", minLots: sNiiMin, maxLots: sNiiMax, minAmount: sNiiMin * lotValue, maxAmount: sNiiMax * lotValue, note: "Allotted by draw of lots for the minimum application size in the category." },
    { category: "Big NII (above ₹10 lakh)", minLots: bNiiMin, maxLots: null, minAmount: bNiiMin * lotValue, maxAmount: null, note: "Two-thirds of the NII portion is reserved for this sub-category under SEBI rules." },
  ];
}
const REGISTRARS: { match: RegExp; name: string; url: string }[] = [
  { match: /mufg|link intime/i, name: "MUFG Intime India", url: "https://in.mpms.mufg.com/Initial_Offer/public-issues.html" },
  { match: /kfin/i, name: "KFin Technologies", url: "https://ipostatus.kfintech.com/" },
  { match: /bigshare/i, name: "Bigshare Services", url: "https://ipo.bigshareonline.com/IPO_Status.html" },
];
export function registrarLink(registrar: string | null): { name: string; url: string } | null {
  if (!registrar) return null;
  const hit = REGISTRARS.find((r) => r.match.test(registrar));
  return hit ? { name: hit.name, url: hit.url } : null;
}
export type ManualGmp = { value: number; source: string; at: string };
export function parseManualGmp(input: unknown): ManualGmp[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((row) => {
    const r = row as Record<string, unknown>;
    const value = typeof r?.value === "number" && Number.isFinite(r.value) ? r.value : null;
    const source = typeof r?.source === "string" && r.source.trim() && r.source.length <= 120 ? r.source.trim() : null;
    const at = typeof r?.at === "string" && Number.isFinite(Date.parse(r.at)) ? r.at : null;
    return value !== null && source && at ? [{ value, source, at }] : [];
  }).slice(-30);
}
export const gmpAgeHours = (at: string, now = Date.now()): number => Math.max(0, (now - Date.parse(at)) / 3600000);

import { applicationTable, debtToEquity, derivedPe, growthPct, latestYear, marginPct, registrarLink, type CuratedIpo } from "../lib/ipo-curated";
const fmt = (n: number | null, digits = 2) => n === null ? "—" : n.toLocaleString("en-IN", { maximumFractionDigits: digits });
const cr = (n: number | null) => n === null ? "—" : "₹" + fmt(n) + " Cr";
const pct = (n: number | null) => n === null ? "—" : fmt(n, 1) + "%";
const signedPct = (n: number | null) => n === null ? "—" : (n > 0 ? "+" : "") + fmt(n, 1) + "%";
function Bars({ title, values, format }: { title: string; values: { label: string; value: number | null }[]; format: (n: number | null) => string }) {
  const max = Math.max(1, ...values.map((v) => Math.abs(v.value ?? 0)));
  return <div className="ipo-trend"><h4>{title}</h4>{values.map((v) => <div className="ipo-trend-row" key={v.label}><span>{v.label}</span><div className="ipo-trend-track" aria-hidden="true"><i className={(v.value ?? 0) < 0 ? "neg" : ""} style={{ width: Math.min(100, Math.abs(v.value ?? 0) / max * 100) + "%" }} /></div><strong>{format(v.value)}</strong></div>)}</div>;
}
export default function IpoCompanyPerformance({ curated, board, allotment, listing }: { curated: CuratedIpo; board: string; allotment: string | null; listing: string | null }) {
  const years = curated.periods.filter((p) => p.kind === "year");
  const latest = latestYear(curated);
  const prev = years.length > 1 ? years[years.length - 2] : null;
  const pe = derivedPe(curated);
  const de = latest ? debtToEquity(latest) : null;
  const registrar = registrarLink(curated.registrar);
  const rows: [string, (p: CuratedIpo["periods"][number]) => string][] = [
    ["Revenue from operations", (p) => cr(p.revenueCr)],
    ["EBITDA", (p) => cr(p.ebitdaCr)],
    ["EBITDA margin (derived)", (p) => pct(marginPct(p.ebitdaCr, p.revenueCr))],
    ["Profit after tax", (p) => cr(p.patCr)],
    ["PAT margin (derived)", (p) => pct(marginPct(p.patCr, p.revenueCr))],
    ["EPS basic", (p) => p.epsBasic === null ? "—" : "₹" + fmt(p.epsBasic)],
    ["EPS diluted", (p) => p.epsDiluted === null ? "—" : "₹" + fmt(p.epsDiluted)],
    ["Net worth", (p) => cr(p.netWorthCr)],
    ["Total borrowings", (p) => cr(p.borrowingsCr)],
    ["Return on net worth", (p) => pct(p.ronwPct)],
    ["NAV per share", (p) => p.navPerShare === null ? "—" : "₹" + fmt(p.navPerShare)],
    ["Operating cash flow", (p) => cr(p.operatingCashFlowCr)],
  ];
  const applications = applicationTable(curated, board);
  return <div className="ipo-performance">
    <p className="ipo-business">{curated.businessOneLiner}</p>
    <div className="ipo-profile-source"><strong>Company performance — restated figures from the offer document</strong><span>{curated.documentLabel}. Curated by hand and verified {curated.verifiedOn}; stub periods are not annualised. <a href={curated.sourceUrl} target="_blank" rel="noreferrer">Official filing ↗</a></span></div>
    {latest && prev && <div className="ipo-profile-metrics">
      <div><span>Revenue growth {latest.label}</span><strong>{signedPct(growthPct(latest.revenueCr, prev.revenueCr))}</strong></div>
      <div><span>PAT growth {latest.label}</span><strong>{signedPct(growthPct(latest.patCr, prev.patCr))}</strong></div>
      <div><span>P/E at upper band (derived)</span><strong>{pe === null ? "Not meaningful" : fmt(pe, 1) + "×"}</strong></div>
      <div><span>Borrowings / net worth {latest.label}</span><strong>{de === null ? "—" : fmt(de) + "×"}</strong></div>
    </div>}
    <div className="ipo-trends">
      <Bars title="Revenue trend" values={curated.periods.map((p) => ({ label: p.label, value: p.revenueCr }))} format={cr} />
      <Bars title="Profit after tax trend" values={curated.periods.map((p) => ({ label: p.label, value: p.patCr }))} format={cr} />
      <Bars title="EBITDA margin" values={curated.periods.map((p) => ({ label: p.label, value: marginPct(p.ebitdaCr, p.revenueCr) }))} format={pct} />
    </div>
    <div className="ipo-table-wrap"><table className="ipo-fin-table"><thead><tr><th>₹ crore unless stated</th>{curated.periods.map((p) => <th key={p.label}>{p.label}{p.kind === "stub" ? " (part-year)" : ""}</th>)}</tr></thead>
      <tbody>{rows.map(([label, get]) => <tr key={label}><th scope="row">{label}</th>{curated.periods.map((p) => <td key={p.label}>{get(p)}</td>)}</tr>)}</tbody></table></div>
    <p>Derived figures are arithmetic on the reported numbers, labelled as such. A dash means the figure was not verified from the document summary — check the prospectus itself. This is factual context, not a rating or a recommendation.</p>
    <h3>What looks strong, what to watch</h3>
    <div className="ipo-strength-risk">
      <div><h4>Strengths in the numbers</h4><ul>{curated.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>
      <div><h4>Risks to read in the prospectus</h4><ul>{curated.risks.map((s) => <li key={s}>{s}</li>)}</ul></div>
    </div>
    <h3>Offer completeness</h3>
    <dl className="ipo-profile-details">
      {curated.faceValue !== null && <div><dt>Face value</dt><dd>₹{fmt(curated.faceValue, 0)} per share</dd></div>}
      {curated.lotSize !== null && <div><dt>Lot size</dt><dd>{fmt(curated.lotSize, 0)} shares{curated.priceHigh !== null ? " · ₹" + fmt(curated.lotSize * curated.priceHigh, 0) + " at upper band" : ""}</dd></div>}
      {curated.promoters.length > 0 && <div><dt>Promoters</dt><dd>{curated.promoters.join(", ")}</dd></div>}
      {curated.promoterHoldingPrePct !== null && <div><dt>Promoter holding before issue</dt><dd>{pct(curated.promoterHoldingPrePct)}{curated.promoterHoldingPostPct !== null ? " → " + pct(curated.promoterHoldingPostPct) + " after" : " · post-issue figure in the final prospectus"}</dd></div>}
      {curated.registrar && <div><dt>Registrar</dt><dd>{curated.registrar}</dd></div>}
    </dl>
    {applications.length > 0 && <><h4>How much an application blocks, by category</h4>
      <div className="ipo-table-wrap"><table className="ipo-fin-table"><thead><tr><th>Category</th><th>Lots</th><th>Shares</th><th>Amount at upper band</th></tr></thead>
        <tbody>{applications.map((a) => <tr key={a.category}><th scope="row">{a.category}</th><td>{a.minLots}{a.maxLots ? "–" + a.maxLots : "+"}</td><td>{curated.lotSize ? fmt(a.minLots * curated.lotSize, 0) + (a.maxLots ? "–" + fmt(a.maxLots * curated.lotSize, 0) : "+") : "—"}</td><td>₹{fmt(a.minAmount, 0)}{a.maxAmount ? "–₹" + fmt(a.maxAmount, 0) : "+"}</td></tr>)}</tbody></table></div>
      <p>{applications[0].note} Reservation percentages and employee/shareholder quotas, where they exist, are in the offer document's offer-structure table.</p></>}
    <h3>Allotment and listing</h3>
    <p>{allotment ? "Basis of allotment is expected around " + allotment + ". " : "Allotment date is confirmed after the issue closes. "}{listing ? "Listing is expected around " + listing + "; the listing price and gain will appear here once the exchange publishes them, with a handoff to the scanner. " : "Listing date and price appear after allotment; nothing is estimated here. "}Check your own result only on the registrar's site — this app never asks for your PAN.</p>
    {registrar && <div className="ipo-document-links"><a href={registrar.url} target="_blank" rel="noreferrer">Check allotment at {registrar.name} ↗</a></div>}
    <h3>Plain-language questions</h3>
    <div className="ipo-faq">
      <details><summary>What does one lot cost me?</summary><p>{curated.lotSize !== null && curated.priceHigh !== null ? "One lot is " + fmt(curated.lotSize, 0) + " shares. At the upper band of ₹" + fmt(curated.priceHigh, 0) + " that blocks ₹" + fmt(curated.lotSize * curated.priceHigh, 0) + " through ASBA or a UPI mandate; the money is only debited if you are allotted shares." : "Lot size is confirmed in the final prospectus shortly before the issue opens."}</p></details>
      <details><summary>Where do these financial numbers come from?</summary><p>Restated figures in the {curated.documentLabel.toLowerCase()}, curated by hand with the document date and a link to the official filing. Growth, margins and P/E marked derived are arithmetic on those figures.</p></details>
      <details><summary>Does a high subscription or GMP mean it will list higher?</summary><p>No. Subscription shows demand during the window and GMP is unofficial grey-market chatter; neither guarantees a listing price. Read the risk factors and financials first.</p></details>
      <details><summary>How is allotment decided?</summary><p>If a category is oversubscribed, retail allotment is by draw of lots for the minimum application size; applying for more lots in retail does not improve your odds. The registrar publishes the basis of allotment.</p></details>
    </div>
  </div>;
}

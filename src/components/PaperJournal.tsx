import { useState } from "react";
import { toCsv, downloadCsvFile, csvFilename } from "../lib/csv-export";
import { PAPER_LIMIT, closePaper, parsePaise, parseQuantity, paperPositionValid, paperSummary, realizedPaise, type PaperPosition } from "../lib/paper-journal";

const money = (paise: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(paise / 100);
const date = (value: string) => new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
const tone = (value: number) => value > 0 ? "gain" : value < 0 ? "loss" : "neutral";
export default function PaperJournal({ positions, onChange, storageAvailable, storageError, onResearch }: {
  positions: PaperPosition[]; onChange: (positions: PaperPosition[]) => void; storageAvailable: boolean;
  storageError: boolean; onResearch: (symbol: string) => void;
}) {
  const [symbol, setSymbol] = useState("");
  const [quantity, setQuantity] = useState("");
  const [entry, setEntry] = useState("");
  const [fee, setFee] = useState("0");
  const [thesis, setThesis] = useState("");
  const [filter, setFilter] = useState<"all" | "open" | "closed">("all");
  const [closing, setClosing] = useState<string | null>(null);
  const [exit, setExit] = useState("");
  const [exitFee, setExitFee] = useState("0");
  const [removing, setRemoving] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [entryError, setEntryError] = useState("");
  const [notice, setNotice] = useState("");
  const summary = paperSummary(positions);
  const visible = positions.filter(p => filter === "all" || (filter === "open" ? !p.closedAt : !!p.closedAt));
  const parsedEntry = parsePaise(entry), parsedQty = parseQuantity(quantity);
  const parsedFee = parsePaise(fee, true);
  function add() {
    setEntryError(""); setNotice("");
    if (storageError || positions.length >= PAPER_LIMIT) return;
    const candidate = { id: crypto.randomUUID(), symbol: symbol.trim().toUpperCase().replace(/\.NS$/, ""), quantity: parsedQty, entryPaise: parsedEntry, entryFeePaise: parsedFee, openedAt: new Date().toISOString(), thesis: thesis.trim() };
    if (!paperPositionValid(candidate)) { setEntryError("Enter a valid NSE-style ticker, 1–100,000 shares, a positive entry price and non-negative fees (up to two decimals)."); return; }
    onChange([candidate, ...positions]); setSymbol(""); setQuantity(""); setEntry(""); setFee("0"); setThesis(""); setFilter("all"); setNotice("Hypothetical entry recorded.");
  }
  function finish(p: PaperPosition) {
    const price = parsePaise(exit), cost = parsePaise(exitFee, true);
    if (price === null || cost === null) { setError("Enter a positive exit price and non-negative exit fees (up to two decimals)."); return; }
    try { onChange(positions.map(item => item.id === p.id ? closePaper(item, price, cost, new Date().toISOString()) : item)); setClosing(null); setError(""); setNotice("Hypothetical exit recorded."); }
    catch { setError("Could not record this exit. Check the entry and try again."); }
  }
  return <section className="paper-desk" aria-labelledby="paper-title">
    <header className="paper-header"><div><div className="section-kicker">Simulation / research lab</div><h1 id="paper-title">Paper trading journal</h1><p>Document hypothetical equity entries and exits with your own prices and costs. No broker connection or automatic fills.</p></div><span className="paper-mode"><i/> Manual simulation</span></header>
    {storageError ? <p className="inline-warning" role="alert">Saved journal could not be read. Changes are disabled to avoid overwriting it.</p> : !storageAvailable && <p className="inline-warning" role="status">Browser storage unavailable. Changes last only for this session.</p>}
    <div className="paper-metrics" aria-label="Simulation summary">
      <div><span>Open simulations</span><strong>{summary.open}</strong><small>{summary.closed} closed</small></div>
      <div><span>Open entry notional</span><strong>{money(summary.entryExposurePaise)}</strong><small>At manual entry prices</small></div>
      <div><span>Closed net result</span><strong className={tone(summary.netPaise)}>{summary.closed ? money(summary.netPaise) : "—"}</strong><small>After entered fees</small></div>
      <div><span>Recorded fees</span><strong>{money(summary.feesPaise)}</strong><small>Entries and exits</small></div>
    </div>
    <div className="paper-layout">
      <form className="paper-panel paper-entry" onSubmit={e=>{e.preventDefault();add();}}>
        <div><h2>Record an entry</h2><p>Long equity scenario · manual assumptions</p></div>
        <label>Ticker<input required maxLength={23} value={symbol} onChange={e=>setSymbol(e.target.value)} placeholder="e.g. RELIANCE" autoCapitalize="characters" /></label>
        <div className="paper-fields"><label>Shares<input required inputMode="numeric" value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="10"/></label><label>Entry price (₹)<input required inputMode="decimal" value={entry} onChange={e=>setEntry(e.target.value)} placeholder="100.00"/></label></div>
        <label>Entry fees (₹)<input required inputMode="decimal" value={fee} onChange={e=>setFee(e.target.value)}/></label>
        <label>Research thesis (optional)<textarea rows={3} maxLength={1000} value={thesis} onChange={e=>setThesis(e.target.value)} placeholder="What are you testing?"/></label>
        <div className="paper-preview"><span>Hypothetical entry cost</span><strong>{parsedEntry !== null && parsedQty !== null && parsedFee !== null ? money(parsedEntry * parsedQty + parsedFee) : "—"}</strong></div>
        {entryError && <p className="inline-warning" role="alert">{entryError}</p>}
        <button className="scan-button" disabled={storageError || positions.length >= PAPER_LIMIT} type="submit">Record hypothetical entry</button>
        {positions.length >= PAPER_LIMIT && <p>Journal limit reached ({PAPER_LIMIT} records).</p>}
      </form>
      <section className="paper-panel paper-history" aria-labelledby="paper-history-title">
        <div className="paper-history-heading"><div><h2 id="paper-history-title">Simulation ledger</h2><p>{positions.length} / {PAPER_LIMIT} records · browser local</p></div><div className="paper-filters" role="group" aria-label="Filter simulations">{(["all","open","closed"] as const).map(f=><button key={f} type="button" aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f[0].toUpperCase()+f.slice(1)}</button>)}</div></div>
        <div aria-live="polite" className="paper-feedback">{notice && <p>{notice}</p>}</div>
        {!visible.length && <div className="paper-empty"><span aria-hidden="true">＋</span><h3>{positions.length ? "No simulations in this view" : "Start with a research hypothesis"}</h3><p>{positions.length ? "Switch filters to see other records." : "Record a hypothetical entry to start tracking your assumptions and later compare the outcome."}</p></div>}
        {visible.map(p=>{const pnl = realizedPaise(p); return <article className="paper-record" key={p.id}>
          <div className="paper-record-head"><div><h3>{p.symbol}</h3><p>{date(p.openedAt)} · {p.quantity.toLocaleString("en-IN")} shares</p></div><span className="paper-status">{p.closedAt ? "Closed" : "Open"}</span></div>
          <dl className="paper-record-metrics"><div><dt>Entry / share</dt><dd>{money(p.entryPaise)}</dd></div><div><dt>Exit / share</dt><dd>{p.exitPaise === undefined ? "—" : money(p.exitPaise)}</dd></div><div><dt>Net result</dt><dd className={pnl === null ? "" : tone(pnl)}>{pnl === null ? "Not closed" : money(pnl)}</dd></div></dl>
          {p.thesis && <p className="paper-thesis">{p.thesis}</p>}
          {p.closedAt && <p>Closed {date(p.closedAt)} · Total fees {money(p.entryFeePaise+(p.exitFeePaise??0))}</p>}
          {closing===p.id ? <form className="paper-exit" onSubmit={e=>{e.preventDefault();finish(p);}}><div className="paper-fields"><label>Exit price (₹)<input required inputMode="decimal" value={exit} onChange={e=>setExit(e.target.value)}/></label><label>Exit fees (₹)<input required inputMode="decimal" value={exitFee} onChange={e=>setExitFee(e.target.value)}/></label></div>{error && <p className="inline-warning" role="alert">{error}</p>}<div className="paper-actions"><button className="scan-button" type="submit">Record hypothetical exit</button><button type="button" onClick={()=>{setClosing(null);setError("");}}>Cancel exit</button></div></form> : <div className="paper-actions">{!p.closedAt && <button type="button" disabled={storageError} onClick={()=>{setClosing(p.id);setExit("");setExitFee("0");setError("");setRemoving(null);}}>Record exit</button>}<button type="button" onClick={()=>onResearch(p.symbol)}>Research ↗</button>{removing===p.id ? <><button type="button" className="loss" onClick={()=>{onChange(positions.filter(item=>item.id!==p.id));setRemoving(null);setNotice("Simulation removed.");}}>Confirm remove</button><button type="button" onClick={()=>setRemoving(null)}>Cancel</button></> : <button type="button" disabled={storageError} onClick={()=>setRemoving(p.id)}>Remove</button>}</div>}
        </article>;})}
      </section>
    </div>
    {summary.closed > 0 && (() => { const closed = positions.filter(x => x.closedAt); const nets = closed.map(x => realizedPaise(x) ?? 0); const positive = nets.filter(n => n > 0).length; const negative = nets.filter(n => n < 0).length; const average = Math.round(nets.reduce((a, b) => a + b, 0) / nets.length); return <section className="journal-learning" aria-labelledby="journal-learning-title"><h2 id="journal-learning-title">What your journal is teaching you</h2><p>{summary.closed} closed {summary.closed === 1 ? "simulation" : "simulations"}: {positive} finished positive, {negative} negative, average net result {money(average)} after fees. These are your own recorded practice outcomes — a mirror for learning, not a forecast.</p><p>Before the next simulation, re-read the thesis on your largest loss and your largest gain. What did you know, what did you assume, and what rule would have changed the decision?</p></section>; })()}
    <div className="export-row"><button type="button" className="export-button" disabled={!positions.length} onClick={() => downloadCsvFile(csvFilename("paper-journal"), toCsv(["symbol","quantity","entry_price_inr","entry_fees_inr","opened_at","thesis","exit_price_inr","exit_fees_inr","closed_at","net_result_inr"], positions.map(x=>[x.symbol,x.quantity,x.entryPaise/100,x.entryFeePaise/100,x.openedAt,x.thesis,x.exitPaise===undefined?"":x.exitPaise/100,x.exitFeePaise===undefined?"":x.exitFeePaise/100,x.closedAt??"",realizedPaise(x)===null?"":realizedPaise(x)!/100])))}>↓ Export journal CSV</button><span>Your records, your file. Export any time — no lock-in.</span></div>
    <p className="paper-foot">All prices and fees are entered by you. No live marks, cash balance, leverage, tax estimates or performance forecasts. Research only; records remain on this browser.</p>
  </section>;
}

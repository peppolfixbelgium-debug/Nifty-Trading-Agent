import { useMemo, useRef, useState } from "react";
import {
  conditionDefs, customChecks, customMatches, parseSavedScans, rulesSentence,
  serializeSavedScans, type ConditionId, type SavedScan,
} from "../lib/custom-scan";
import { scanPresets, type PresetId } from "../lib/scan-presets";
import type { ScanResult } from "../lib/types";

const KEY = "nifty-custom-scans-v1";
const presetSeed: Record<PresetId, ConditionId[]> = {
  trending: ["day-up", "above-ema20", "ema20-above-ema50", "rsi-50-70"],
  "short-term": ["rules-passed", "rsi-50-70"],
  "long-term": ["above-sma200", "above-ema50"],
  defensive: ["above-sma200", "day-calm"],
};
const fixed = (v: number | null, d = 2) => v === null ? "—" : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

export default function CustomScanBuilder({ results, hasData, onChart, savedSymbols, onSave, saveDisabled }: {
  results: ScanResult[]; hasData: boolean; onChart: (s: string) => void;
  savedSymbols: string[]; onSave: (s: string) => void; saveDisabled: boolean;
}) {
  const [conditions, setConditions] = useState<ConditionId[]>(["above-ema20", "rsi-50-70", "volume-1-5"]);
  const [name, setName] = useState("My scan");
  const [selected, setSelected] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedScan[]>(() => { try { return parseSavedScans(localStorage.getItem(KEY)); } catch { return []; } });
  const [notice, setNotice] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => hasData ? customMatches(conditions, results) : [], [conditions, results, hasData]);
  const selectedRow = matches.find(r => r.symbol === selected) ?? matches[0] ?? null;

  const persist = (next: SavedScan[]) => { setSaved(next); try { localStorage.setItem(KEY, serializeSavedScans(next)); } catch { setNotice("Browser storage unavailable — scan kept for this session only."); } };
  const toggle = (id: ConditionId) => { setSelected(null); setConditions(c => c.includes(id) ? c.filter(x => x !== id) : [...c, id]); };
  const saveScan = () => {
    if (!conditions.length) { setNotice("Add at least one condition before saving."); return; }
    const scan: SavedScan = { name: name.trim() || "My scan", conditions, savedAt: new Date().toISOString() };
    persist([scan, ...saved.filter(s => s.name !== scan.name)].slice(0, 24));
    setNotice(`Saved “${scan.name}” in this browser. Export it below to keep a copy.`);
  };
  const exportScans = () => {
    const blob = new Blob([serializeSavedScans(saved.length ? saved : [{ name: name.trim() || "My scan", conditions, savedAt: new Date().toISOString() }])], { type: "application/json" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "nifty-custom-scans.json"; a.click(); URL.revokeObjectURL(url);
  };
  const importScans = async (file: File) => {
    const imported = parseSavedScans(await file.text());
    if (!imported.length) { setNotice("That file did not contain a valid saved scan."); return; }
    persist([...imported, ...saved].slice(0, 24));
    setName(imported[0].name); setConditions(imported[0].conditions);
    setNotice(`Imported ${imported.length} scan${imported.length === 1 ? "" : "s"}; loaded “${imported[0].name}”.`);
  };

  return <section className="custom-scan" aria-labelledby="custom-scan-title">
    <div className="preset-head"><div>
      <h3 id="custom-scan-title">Build your own scan, in plain language</h3>
      <p>Start from a preset or pick conditions yourself. Every condition must pass (AND logic), a missing value never counts as a pass, and matches are candidates to inspect — never recommendations.</p>
    </div></div>
    <div className="preset-chips" role="group" aria-label="Start from a preset">
      <span>Modify a preset:</span>
      {scanPresets.map(p => <button key={p.id} type="button" onClick={() => { setConditions(presetSeed[p.id]); setName(`${p.intent} (mine)`); setSelected(null); }}>{p.intent}</button>)}
      <button type="button" onClick={() => { setConditions([]); setName("My scan"); }}>Start blank</button>
    </div>
    <div className="condition-grid" role="group" aria-label="Scan conditions">
      {conditionDefs.map(def => <button key={def.id} type="button" aria-pressed={conditions.includes(def.id)}
        className={"condition-chip" + (conditions.includes(def.id) ? " selected" : "")} onClick={() => toggle(def.id)}>
        <strong>{conditions.includes(def.id) ? "✓ " : ""}{def.label}</strong><small>{def.explains}</small>
      </button>)}
      <div className="condition-chip is-disabled" aria-disabled="true">
        <strong>Delivery % condition</strong>
        <small>Not available yet — no free licensed delivery feed exists. See the delivery panel below; we will not scrape exchange data against its terms.</small>
      </div>
    </div>
    <p className="rules-sentence" aria-live="polite">{rulesSentence(name.trim() || "My scan", conditions)}</p>
    <div className="custom-scan-bar">
      <label>Scan name <input value={name} maxLength={60} onChange={e => setName(e.target.value)} aria-label="Custom scan name" /></label>
      <strong>{hasData ? `${matches.length} match${matches.length === 1 ? "" : "es"}` : "Run the scan first"}</strong>
      <button type="button" onClick={saveScan}>Save scan</button>
      <button type="button" onClick={exportScans}>Export scan JSON</button>
      <button type="button" onClick={() => fileRef.current?.click()}>Import scan JSON</button>
      <input ref={fileRef} type="file" accept="application/json,.json" hidden aria-label="Import scan JSON file"
        onChange={e => { const f = e.target.files?.[0]; if (f) void importScans(f); e.target.value = ""; }} />
    </div>
    {notice && <p className="inline-warning" role="status">{notice}</p>}
    {saved.length > 0 && <div className="preset-chips" role="group" aria-label="Your saved scans">
      <span>Your scans:</span>
      {saved.map(s => <button key={s.name + s.savedAt} type="button" onClick={() => { setName(s.name); setConditions(s.conditions); setSelected(null); }}>{s.name}</button>)}
    </div>}
    <div className="preset-body custom-scan-body">
      <div className="preset-matches">
        {!hasData && <p className="empty-state">Run the scan to see live matches for your conditions.</p>}
        {hasData && conditions.length === 0 && <p className="empty-state">No conditions chosen — pick at least one above.</p>}
        {hasData && conditions.length > 0 && matches.length === 0 && <p className="empty-state">No stocks pass every condition on the latest scan. That is a valid result — do not loosen rules just to force a list.</p>}
        {matches.map(row => <div key={row.symbol} className={"preset-match" + (selectedRow?.symbol === row.symbol ? " is-selected" : "")}>
          <button type="button" className="preset-match-main" aria-pressed={selectedRow?.symbol === row.symbol} onClick={() => setSelected(row.symbol)}>
            <span className="preset-match-id"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small></span>
            <span className="preset-match-nums"><span>{fixed(row.lastPrice)}</span>
              <span className={row.changePct === null ? "" : row.changePct >= 0 ? "positive" : "negative"}>{row.changePct === null ? "—" : `${row.changePct > 0 ? "+" : ""}${row.changePct.toFixed(2)}%`}</span>
              <span>RSI {fixed(row.rsi14, 1)}</span><span>Vol {row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume)}×`}</span></span>
          </button>
          <span className="preset-match-actions">
            <button type="button" className="watch-chart-open" onClick={() => onChart(row.symbol)}>Chart</button>
            <button type="button" className="v2-pin" disabled={saveDisabled || savedSymbols.includes(row.symbol)} onClick={() => onSave(row.symbol)}>
              {savedSymbols.includes(row.symbol) ? "Saved" : "＋ Save"}</button>
          </span>
        </div>)}
      </div>
      <div className="preset-why" aria-live="polite">
        <h4>Why {selectedRow ? selectedRow.symbol.replace(".NS", "") : "a stock"} matched your scan</h4>
        {selectedRow
          ? <ul>{customChecks(conditions, selectedRow).map(c => <li key={c.label} data-pass={c.pass === null ? "unknown" : String(c.pass)}>
              <span aria-hidden="true">{c.pass === null ? "?" : c.pass ? "✓" : "✗"}</span>
              <div><strong>{c.label}</strong><small>Rule: {c.threshold} · Actual: {c.value}</small></div></li>)}</ul>
          : <p>Select a match to see each of your conditions beside the stock's actual values.</p>}
      </div>
    </div>
  </section>;
}

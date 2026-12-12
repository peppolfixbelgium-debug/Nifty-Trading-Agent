import { useMemo, useState } from "react";
import { presetById, presetMatches, scanPresets, whyMatched, type PresetId } from "../lib/scan-presets";
import type { MarketRegime, ScanResult } from "../lib/types";

const fixed = (v: number | null, d = 2) => v === null || !Number.isFinite(v) ? "—" : v.toLocaleString("en-IN", { minimumFractionDigits: d, maximumFractionDigits: d });

export default function PresetScans({ results, regime, hasData, onChart, savedSymbols, onSave, saveDisabled }: {
  results: ScanResult[]; regime: MarketRegime; hasData: boolean;
  onChart: (symbol: string) => void; savedSymbols: string[];
  onSave: (symbol: string) => void; saveDisabled: boolean;
}) {
  const [presetId, setPresetId] = useState<PresetId>("trending");
  const [selected, setSelected] = useState<string | null>(null);
  const [refinement, setRefinement] = useState<"all" | "rules-passed" | "strong-volume">("all");
  const preset = presetById(presetId);
  const matches = useMemo(() => hasData ? presetMatches(presetId, results, regime) : [], [presetId, results, regime, hasData]);
  const selectedRow = matches.find(r => r.symbol === selected) ?? matches[0] ?? null;

  return <section className="preset-scans" aria-labelledby="preset-title">
    <div className="preset-head">
      <div>
        <h3 id="preset-title">Start from an intent, not a blank screen</h3>
        <p>Each preset is a fixed, visible rule set over the latest scan. Matches are candidates to inspect — never recommendations. Pick a preset, read its rules, then check why a stock matched.</p>
      </div>
    </div>
    <div className="preset-tabs" role="group" aria-label="Preset scans by intent">
      {scanPresets.map(p => {
        const count = hasData ? presetMatches(p.id, results, regime).length : null;
        return <button key={p.id} type="button" aria-pressed={presetId === p.id} className={presetId === p.id ? "selected" : ""}
          onClick={() => { setPresetId(p.id); setSelected(null); }}>
          <span>{p.intent}</span><strong>{count === null ? "—" : count}</strong>
        </button>;
      })}
    </div>
    <div className="preset-chips" role="group" aria-label="Refine this preset">
        <span>Make it stricter:</span>
        {([["all", "All matches"], ["rules-passed", "Setup rules passed only"], ["strong-volume", "Volume 1.5×+ only"]] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={refinement === value} className={refinement === value ? "selected" : ""} onClick={() => setRefinement(value)}>{label}</button>)}
      </div>
      <div className="preset-body">
      <div className="preset-rules">
        <h4>{preset.title}</h4>
        <p>{preset.description}</p>
        <p className="preset-rules-label">Exact rules</p>
        <ul>{preset.rules.map(rule => <li key={rule}>{rule}</li>)}</ul>
        <p className="preset-disclaimer">Reference level, invalidation and measured move in the table below are research arithmetic from these rules — not entry, stop-loss or target advice. Decide and verify with your broker before acting.</p>
      </div>
      <div className="preset-matches">
        {!hasData && <p className="empty-state">Run the scan to see preset matches with reasons.</p>}
        {hasData && matches.length === 0 && <p className="empty-state">No stocks pass every rule in this preset on the latest scan. That is a valid result — do not loosen rules just to force a list.</p>}
        {matches.map(row => <div key={row.symbol} className={"preset-match" + (selectedRow?.symbol === row.symbol ? " is-selected" : "")}>
          <button type="button" className="preset-match-main" aria-pressed={selectedRow?.symbol === row.symbol} onClick={() => setSelected(row.symbol)}>
            <span className="preset-match-id"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small></span>
            <span className="preset-match-nums">
              <span>{fixed(row.lastPrice)}</span>
              <span className={row.changePct === null ? "" : row.changePct >= 0 ? "positive" : "negative"}>{row.changePct === null ? "—" : `${row.changePct > 0 ? "+" : ""}${row.changePct.toFixed(2)}%`}</span>
              <span>RSI {fixed(row.rsi14, 1)}</span>
              <span>Vol {row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume)}×`}</span>
            </span>
          </button>
          <span className="preset-match-actions">
            <button type="button" className="watch-chart-open" onClick={() => onChart(row.symbol)}>Chart</button>
            <button type="button" className="v2-pin" disabled={saveDisabled || savedSymbols.includes(row.symbol)} onClick={() => onSave(row.symbol)}>
              {savedSymbols.includes(row.symbol) ? "Saved" : "＋ Save"}
            </button>
          </span>
        </div>)}
      </div>
      <div className="preset-why" aria-live="polite">
        <h4>Why {selectedRow ? selectedRow.symbol.replace(".NS", "") : "a stock"} matched</h4>
        {selectedRow
          ? <ul>{whyMatched(presetId, selectedRow, regime).map(check => <li key={check.label} data-pass={check.pass === null ? "unknown" : String(check.pass)}>
              <span aria-hidden="true">{check.pass === null ? "?" : check.pass ? "✓" : "✗"}</span>
              <div><strong>{check.label}</strong><small>Rule: {check.threshold} · Actual: {check.value}</small></div>
            </li>)}</ul>
          : <p>Select a match to see each rule beside the stock's actual values.</p>}
        {selectedRow && <p className="preset-why-reason">{selectedRow.reason}</p>}
      </div>
    </div>
  </section>;
}

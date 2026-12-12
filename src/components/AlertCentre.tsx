import { useEffect, useMemo, useRef, useState } from "react";
import {
  alertKindExplains, alertKindLabel, evaluateAlerts, parseAlertEvents, parseAlertRules,
  type AlertEvent, type AlertRule, type AlertRuleKind, type AlertState,
} from "../lib/alert-rules";
import { scanPresets, type PresetId } from "../lib/scan-presets";
import type { MarketRegime, ScanResult } from "../lib/types";
import FreshnessBadge from "./FreshnessBadge";

const RULES_KEY = "nifty-alert-rules-v1", EVENTS_KEY = "nifty-alert-events-v1", STATE_KEY = "nifty-alert-state-v1";
const load = <T,>(key: string, parse: (raw: string | null) => T, fallback: T): T => {
  try { return parse(localStorage.getItem(key)); } catch { return fallback; }
};
const store = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* session only */ } };

export default function AlertCentre({ results, regime, hasData, savedSymbols, scanAsOf, source, onChart }: {
  results: ScanResult[]; regime: MarketRegime; hasData: boolean; savedSymbols: string[];
  scanAsOf: string | null; source: string; onChart: (s: string) => void;
}) {
  const [rules, setRules] = useState<AlertRule[]>(() => load(RULES_KEY, parseAlertRules, []));
  const [events, setEvents] = useState<AlertEvent[]>(() => load(EVENTS_KEY, parseAlertEvents, []));
  const [symbol, setSymbol] = useState("");
  const [kind, setKind] = useState<AlertRuleKind>("price-crosses-reference");
  const [presetId, setPresetId] = useState<PresetId>("trending");
  const [notice, setNotice] = useState("");
  const [notifyPermission, setNotifyPermission] = useState<string>(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const lastEvaluated = useRef<string | null>(null);

  const symbolOptions = useMemo(() => {
    const fromScan = results.map(r => r.symbol);
    return [...new Set([...savedSymbols, ...fromScan])].sort();
  }, [results, savedSymbols]);
  const unread = events.filter(e => !e.read).length;

  // Evaluate whenever a fresh scan arrives (new generatedAt). Transitions only.
  useEffect(() => {
    if (!hasData || !scanAsOf || lastEvaluated.current === scanAsOf || !rules.length) return;
    lastEvaluated.current = scanAsOf;
    const previous = load<AlertState>(STATE_KEY, raw => { try { return raw ? JSON.parse(raw) as AlertState : {}; } catch { return {}; } }, {});
    const { events: fresh, state } = evaluateAlerts(rules, results, regime, previous, scanAsOf);
    store(STATE_KEY, state);
    if (fresh.length) {
      setEvents(prev => { const next = [...fresh, ...prev].slice(0, 100); store(EVENTS_KEY, next); return next; });
      if (typeof Notification !== "undefined" && Notification.permission === "granted") {
        for (const e of fresh) { try { new Notification("Nifty Intelligence alert", { body: e.message }); } catch { /* in-app copy remains */ } }
      }
    }
  }, [hasData, scanAsOf, rules, results, regime]);

  const addRule = () => {
    const sym = (symbol || symbolOptions[0] || "").toUpperCase();
    if (!sym) { setNotice("Run a scan or save a stock first, then choose a symbol."); return; }
    const rule: AlertRule = {
      id: `${sym}-${kind}-${kind.startsWith("preset") ? presetId : ""}-${Date.now()}`,
      symbol: sym, kind, presetId: kind.startsWith("preset") ? presetId : undefined,
      createdAt: new Date().toISOString(), enabled: true,
    };
    if (rules.some(r => r.symbol === sym && r.kind === kind && r.presetId === rule.presetId)) { setNotice("That alert already exists."); return; }
    const next = [...rules, rule]; setRules(next); store(RULES_KEY, next);
    lastEvaluated.current = null; // record baseline on next evaluation without firing
    setNotice(`Alert set for ${sym.replace(".NS", "")}. It will fire here when a fresh scan shows the change — nothing is monitored while the app is closed.`);
  };
  const removeRule = (id: string) => { const next = rules.filter(r => r.id !== id); setRules(next); store(RULES_KEY, next); };
  const markAllRead = () => { const next = events.map(e => ({ ...e, read: true })); setEvents(next); store(EVENTS_KEY, next); };
  const enableNotifications = async () => {
    if (typeof Notification === "undefined") { setNotice("This browser does not support notifications; alerts still appear here."); return; }
    setNotifyPermission(await Notification.requestPermission());
  };

  return <section className="alert-centre" aria-labelledby="alert-centre-title">
    <div className="watch-alerts-head">
      <h3 id="alert-centre-title">Alert centre{unread ? ` · ${unread} new` : ""}</h3>
      <span>In-app alerts from fresh scans — no background or email delivery yet</span>
    </div>
    <FreshnessBadge source={source} asOf={scanAsOf} unavailable={!hasData} />
    <p className="alert-honesty">How this works, honestly: your rules are stored in this browser and checked each time a fresh scan loads. If the app is closed, nothing is monitored and no email is sent — email alerts need a mail provider account, which has not been set up. Browser notifications below only fire while this app is open in a tab.</p>
    <div className="alert-form">
      <label>Stock
        <select value={symbol || symbolOptions[0] || ""} onChange={e => setSymbol(e.target.value)} aria-label="Alert stock">
          {symbolOptions.length === 0 && <option value="">Run a scan first</option>}
          {symbolOptions.map(s => <option key={s} value={s}>{s.replace(".NS", "")}</option>)}
        </select>
      </label>
      <label>Tell me when
        <select value={kind} onChange={e => setKind(e.target.value as AlertRuleKind)} aria-label="Alert condition">
          {(Object.keys(alertKindLabel) as AlertRuleKind[]).map(k => <option key={k} value={k}>{alertKindLabel[k]}</option>)}
        </select>
      </label>
      {kind.startsWith("preset") && <label>Preset
        <select value={presetId} onChange={e => setPresetId(e.target.value as PresetId)} aria-label="Alert preset">
          {scanPresets.map(p => <option key={p.id} value={p.id}>{p.intent}</option>)}
        </select>
      </label>}
      <button type="button" onClick={addRule}>Add alert</button>
      {notifyPermission === "default" && <button type="button" onClick={() => void enableNotifications()}>Enable browser notifications</button>}
      {notifyPermission === "granted" && <span className="alert-notify-state">Browser notifications on (this tab only)</span>}
      {notifyPermission === "denied" && <span className="alert-notify-state">Browser notifications blocked in browser settings; in-app alerts still work</span>}
    </div>
    <p className="alert-explains">{alertKindExplains[kind]}</p>
    {notice && <p className="inline-warning" role="status">{notice}</p>}
    {rules.length > 0 && <ul className="alert-rules">{rules.map(r => <li key={r.id}>
      <span><strong>{r.symbol.replace(".NS", "")}</strong> — {alertKindLabel[r.kind]}{r.presetId ? ` (${scanPresets.find(p => p.id === r.presetId)?.intent})` : ""}</span>
      <button type="button" onClick={() => removeRule(r.id)} aria-label={`Remove alert for ${r.symbol}`}>Remove</button>
    </li>)}</ul>}
    {events.length > 0 && <>
      <div className="alert-history-head"><h4>Triggered alerts</h4>{unread > 0 && <button type="button" onClick={markAllRead}>Mark all read</button>}</div>
      <ul className="alert-events">{events.slice(0, 12).map(e => <li key={e.id} className={e.read ? "" : "is-unread"}>
        <span>{e.message}<small>Triggered {new Date(e.triggeredAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST{e.scanAsOf ? ` · scan as of ${new Date(e.scanAsOf).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST` : ""}</small></span>
        <button type="button" onClick={() => onChart(e.symbol)}>Open chart ↗</button>
      </li>)}</ul>
    </>}
    {rules.length === 0 && events.length === 0 && <p>No alerts yet. Pick a stock and a condition above — for example, tell me when a saved stock's price crosses its reference level.</p>}
  </section>;
}

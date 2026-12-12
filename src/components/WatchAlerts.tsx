import { watchlistAlerts } from "../lib/alerts";
import type { ScanResult } from "../lib/types";
export default function WatchAlerts({ results, savedSymbols, onChart }: { results: ScanResult[]; savedSymbols: string[]; onChart: (symbol: string) => void }) {
  const alerts = watchlistAlerts(results, savedSymbols);
  return <section className="watch-alerts" aria-labelledby="watch-alerts-title">
    <div className="watch-alerts-head"><h3 id="watch-alerts-title">Watchlist check</h3><span>In-app only, from the scan on this page — no background alerts yet</span></div>
    {!savedSymbols.length ? <p>Save stocks to your notebook and this panel will flag when one passes its setup rules or trades at unusual volume in a scan. Nothing is monitored while the app is closed.</p>
      : !alerts.length ? <p>None of your {savedSymbols.length} saved {savedSymbols.length === 1 ? "stock" : "stocks"} passed setup rules or traded at unusual volume in this scan. That is information too — no action needed.</p>
      : <ul>{alerts.map(a => <li key={a.symbol + a.kind}><span>{a.message}</span><button type="button" onClick={() => onChart(a.symbol)}>Open chart ↗</button></li>)}</ul>}
  </section>;
}

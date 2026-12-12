import { sourceDateLabel } from "../lib/scan-source-sessions.js";
import type { Activity } from "../lib/research-activity.js";
const format = (at: string) => new Date(at).toLocaleString("en-IN", {timeZone:"Asia/Kolkata", day:"2-digit", month:"short", hour:"2-digit", minute:"2-digit"});
export default function ResearchActivity({events, busy, storageAvailable, onScan}: {events: Activity[]; busy: boolean; storageAvailable: boolean; onScan: () => void}) {
  return <section className="v2-activity" aria-labelledby="activity-title">
    <div className="v2-activity-header"><div><div className="section-kicker">RESEARCH OPERATIONS / LOG</div><h1 id="activity-title">Agent activity</h1><p>Observed scanner requests from this browser. No simulated activity or broker orders.</p></div><button className="scan-button" disabled={busy} onClick={onScan}>{busy ? "Scanning…" : "↻ Run research scan"}</button></div>
    <div className="v2-activity-grid">
      <div><small>Local records</small><strong>{events.length}</strong><span>Most recent 25 requests</span></div>
      <div><small>Latest coverage</small><strong>{events[0]?.total ? events[0].usable + " / " + events[0].total : "—"}</strong><span>Usable instruments</span></div>
      <div><small>Scheduled scan</small><strong>08:30 IST</strong><span>Weekdays · configured, not verified</span></div>
    </div>
    {!storageAvailable && <p className="inline-warning" role="status">Browser storage unavailable. Activity will only be retained in this session.</p>}
    <div className="v2-activity-list" aria-busy={busy}><h2>Recent research requests</h2>
      {busy && <p role="status">A scanner request is in progress.</p>}
      {!events.length && <p className="empty-state">No local activity recorded yet. Run a research scan to begin.</p>}
      {events.map((event,index) => <article key={event.at + index} className="v2-activity-event">
        <span className={"v2-activity-dot " + event.status} aria-hidden="true"/>
        <div><strong>{event.trigger === "manual" ? "Manual refresh" : "Workspace scan"}</strong><small>{format(event.at)} IST · {event.cached ? "Cached response" : event.total ? "Scanner response" : "No usable response"}</small>{event.sourceAlignment && <small className="activity-source-date">Candle: {sourceDateLabel(event.sourceDate)} · {event.sourceAlignment === "ALIGNED" ? "dates agree" : event.sourceAlignment === "MIXED" ? "mixed source dates" : "dates incomplete"}</small>}</div>
        <span className="v2-activity-coverage">{event.usable} / {event.total} usable</span><span className={"v2-activity-status " + event.status}>{event.status}</span>
      </article>)}
    </div><p className="v2-activity-note">Stored in this browser only. The scanner also retains its last usable snapshot locally for up to seven days, including theoretical risk settings. Server-side cron execution history is not connected to this log; the configured schedule does not establish that a run succeeded. Candle dates do not certify exchange freshness.</p>
  </section>;
}


import FreshnessBadge from "./FreshnessBadge";

/**
 * Results / corporate-actions calendar.
 * No verified free source with redistribution terms has been integrated yet,
 * so this panel is deliberately honest: it explains the gap and links to the
 * official exchange calendars instead of inventing dates.
 */
export default function ResultsCalendar() {
  return <section className="results-calendar" aria-labelledby="calendar-title">
    <div className="calendar-head">
      <div>
        <h2 id="calendar-title">Results and corporate actions</h2>
        <p>Knowing when a company reports — or goes ex-dividend, splits or issues a bonus — matters before you act on any setup. Check your shortlist against the official calendars.</p>
      </div>
      <FreshnessBadge source="Exchange calendars" unavailable />
    </div>
    <div className="calendar-gap" role="note">
      <strong>Calendar feed not connected yet</strong>
      <p>We don't show results or ex-dates because there is no free, licensed source we can republish: NSE and BSE offer this data through paid data products, and their website terms prohibit automated collection and redistribution. Rather than scrape it or estimate dates, we link you to the official records. This panel will show dated events here if a verified, licensed source is connected.</p>
      <div className="calendar-links">
        <a href="https://www.nseindia.com/companies-listing/corporate-filings-event-calendar" target="_blank" rel="noreferrer">NSE corporate events calendar ↗</a>
        <a href="https://www.nseindia.com/companies-listing/corporate-filings-actions" target="_blank" rel="noreferrer">NSE corporate actions ↗</a>
        <a href="https://www.bseindia.com/corporates/corporate_act.aspx" target="_blank" rel="noreferrer">BSE corporate actions ↗</a>
        <a href="https://www.bseindia.com/markets/equity/EQReports/Announcements.aspx" target="_blank" rel="noreferrer">BSE announcements ↗</a>
      </div>
      <p className="calendar-how">How to use it in your routine: after building a shortlist in the scanner, search each symbol on the NSE events calendar. If results are due within a few days, treat the setup as higher risk — prices often gap on results — and note the date in your research notebook.</p>
    </div>
  </section>;
}

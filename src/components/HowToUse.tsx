type GuidePage = "overview" | "scanner" | "charts" | "heatmap" | "notebook" | "paper" | "ipo" | "options" | "research" | "strategy" | "backtest";

const steps: Array<{ title: string; body: string; page: GuidePage; action: string }> = [
  { title: "Start with the market, not a stock", body: "Open the command centre. The regime tells you whether the broad trend is bullish, mixed or bearish, breadth shows how many stocks are advancing versus declining, and India VIX shows how nervous option prices are. If the regime is bearish and breadth is weak, treat every long idea with extra caution that day.", page: "overview", action: "Open command centre" },
  { title: "Let the scanner make a shortlist", body: "The market scanner checks its stock universe against fixed daily rules and sorts each stock into Triggered, Watch, Avoid, Need data or Data error. Start with Triggered, then Watch. Set your capital and risk per trade in the position calculator first, so quantities match your own risk limits.", page: "scanner", action: "Open market scanner" },
  { title: "Check the chart yourself", body: "Open the chart for any stock that interests you. Look at where price sits against its moving averages, whether volume supports the move, and whether the trigger, stop and target levels make sense on the chart. A scanner row is a prompt to look, not a decision.", page: "charts", action: "Open charts" },
  { title: "Put it in sector context", body: "Check the heatmap to see whether the stock's sector is moving with it or against it. Tile colour shows the daily change and tile size shows traded volume, so big bright tiles are where money actually moved. A strong stock in a weak sector needs a better reason than a strong stock in a strong sector.", page: "heatmap", action: "Open market heatmaps" },
  { title: "Write it down before you act", body: "Save the stock to your research notebook with your thesis in your own words, and record any hypothetical trade in the paper journal. Reviewing your own notes later is how you learn which of your reasons actually worked. Nothing here places an order.", page: "notebook", action: "Open research notebook" }
];

const views: Array<{ name: string; use: string; page: GuidePage }> = [
  { name: "Command centre", use: "Your daily starting point: index, regime, VIX, breadth, sectors and scan status at a glance.", page: "overview" },
  { name: "Market scanner", use: "Daily shortlist: intent presets with why-matched rules, your own plain-language custom scan builder, alert centre, and reference level / invalidation / measured move with theoretical quantity. Alerts are checked when a fresh scan loads — nothing is monitored while the app is closed, and there is no email delivery yet.", page: "scanner" },
  { name: "Charts", use: "Price history with moving averages, volume and RSI for one stock at a time.", page: "charts" },
  { name: "Market heatmaps", use: "Whole-market and sector context: who moved, how much, and on what volume.", page: "heatmap" },
  { name: "Stock research", use: "Fundamentals, valuation and disclosures when you want to understand a company, not just its price.", page: "research" },
  { name: "IPO intelligence", use: "Open and upcoming issues, price bands and reported subscription. GMP figures are an unofficial sample, labelled as such.", page: "ipo" },
  { name: "Options", use: "Option chains only when an entitled provider feed is connected. If it says no snapshot, there is no live options data — the app will not invent quotes.", page: "options" },
  { name: "Strategy lab and backtest", use: "How the rule sets behaved historically, with validation gates and limitations stated. Past simulation is not a forecast.", page: "strategy" },
  { name: "Notebook and paper journal", use: "Your theses and hypothetical trades, saved in this browser. They do not sync across devices yet.", page: "paper" }
];

const numbers: Array<{ term: string; meaning: string }> = [
  { term: "Breadth / advance-decline", meaning: "How many stocks rose versus fell. Rising index with weak breadth means a few large stocks are carrying the market." },
  { term: "India VIX", meaning: "Expected volatility priced into index options. Higher means more fear and wider daily swings; size positions accordingly." },
  { term: "Reference level, invalidation, measured move", meaning: "Research arithmetic from the scan rules: the level that would activate the setup, the level that says the idea is wrong, and the measured objective. Not entry, stop-loss or target advice, and not orders." },
  { term: "Delivery percentage", meaning: "Share of traded quantity delivered to demat accounts, published end-of-day by the exchange. Not shown in-app yet: no free source may legally be republished, so the scanner links to the official NSE page instead of scraping it." },
  { term: "Quantity (Qty*)", meaning: "Theoretical position size from your capital and risk settings, capped at 1% risk per trade. It is arithmetic to help you think, not an instruction to buy that many shares." },
  { term: "Coverage", meaning: "How many instruments had usable data in the scan. Low coverage means the shortlist is built on partial information." },
  { term: "Stale, cached, saved snapshot", meaning: "The data shown is older than the latest session or came from your browser's saved copy. Refresh before relying on it, and check the session date shown." },
  { term: "RSI and relative volume", meaning: "RSI gauges momentum strength; relative volume compares today's trading with its usual level. Both describe the past, neither predicts tomorrow." }
];

export default function HowToUse({ onNavigate }: { onNavigate: (page: GuidePage) => void }) {
  return <section className="guide" aria-labelledby="guide-title">
    <header className="guide-head">
      <div className="section-kicker">Getting started</div>
      <h1 id="guide-title">How to use Nifty Intelligence</h1>
      <p>This is a research workspace. It helps you understand the market and build a shortlist with reasons you can check. It does not place orders, and nothing in it is a recommendation to buy or sell. Verify anything important with your broker and exchange data before acting.</p>
    </header>

    <h2>Your daily routine, in five steps</h2>
    <ol className="guide-steps">
      {steps.map((step, index) => <li key={step.title}>
        <span className="guide-step-n" aria-hidden="true">{index + 1}</span>
        <div><h3>{step.title}</h3><p>{step.body}</p>
        <button type="button" className="guide-link" onClick={() => onNavigate(step.page)}>{step.action}</button></div>
      </li>)}
    </ol>


    <h2>Install it on your phone</h2>
    <div className="guide-boundary" role="note">
      <p><strong>Android (Chrome):</strong> open this site in Chrome, tap the <strong>Install app</strong> prompt if it appears — or tap the ⋮ menu, then <strong>Install app</strong> (older Chrome: <strong>Add to Home screen</strong>) — then tap <strong>Install</strong>. Nifty Intelligence appears on your home screen with its candlestick-N icon and opens full-screen, without browser bars. Long-press the icon for shortcuts to the scanner, IPO intelligence and this guide.</p>
      <p><strong>iPhone (Safari):</strong> tap <strong>Share</strong>, scroll down, tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>.</p>
      <p>The installed app is the same research workspace and updates itself automatically — when a new version is ready you will see an “Update ready” bar; tap <strong>Refresh to update</strong>. Offline, the app shell still opens and your saved notebook, journal and snapshots remain readable, but market data is never cached or faked: anything shown offline is your last saved snapshot with its own timestamp, and an offline banner says so. Alerts are still checked only while the app is open; installing does not add background monitoring.</p>
    </div>

    <h2>What each view is for</h2>
    <div className="guide-views">
      {views.map(view => <button type="button" key={view.name} onClick={() => onNavigate(view.page)}>
        <strong>{view.name}</strong><span>{view.use}</span>
      </button>)}
    </div>

    <h2>Reading the numbers</h2>
    <dl className="guide-numbers">
      {numbers.map(item => <div key={item.term}><dt>{item.term}</dt><dd>{item.meaning}</dd></div>)}
    </dl>

    <div className="guide-boundary" role="note">
      <h2>The honest boundaries</h2>
      <p>Market data comes from public and unofficial sources and can be delayed, incomplete or unavailable; the app labels stale and cached data instead of hiding it. IPO grey-market premium is an unofficial sample, not exchange data. Options need an entitled provider connection, so that view may show no live chain. Backtests replay history with estimated costs and do not prove a strategy will work. Your notebook, journal and saved snapshots live in this browser only.</p>
      <p>Use the app to ask better questions and keep better notes. The decision, and the order if you place one with your broker, remain yours.</p>
    </div>
  </section>;
}

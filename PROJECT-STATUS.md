# Project Status — 30 November 2026

This project is a research and screening tool. It is not an autonomous trading system, does not place orders and does not prove a strategy is profitable.

## Five delivery indicators

| Indicator | Status | Current evidence and gap |
|---|---|---|
| Development | AMBER | NSE scanner, daily technical research, stock charts, long-term research, backtesting, opportunity scanner, institutional-activity endpoint and options workspace are present. Angel One integration is still in draft PR #11; premium terminal changes are in PR #10. |
| Testing | AMBER | Latest main commit `0848b53` has a successful Vercel check. Provider-backed options and live-session behavior still require exact-provider integration and acceptance. Open feature PRs are not part of main. |
| Deployment | GREEN / VERIFY | Latest main commit has a successful Vercel deployment check. Confirm the exact production SHA and server-side provider configuration. |
| Acceptance | AMBER | EOD screening is the baseline. Yahoo Finance is unofficial and can be delayed, incomplete or rate-limited. Options data requires valid provider authorization and applicable entitlement. Backtesting needs careful out-of-sample and data-quality review. |
| Business readiness | INTERNAL / NOT VALIDATED | No customer-facing commercial launch is approved or evidenced. Treat the application as a private research tool until reliability, data rights, user acceptance and commercial intent are separately established. |

## Next actions

1. Stabilize and document market-data provider coverage and freshness.
2. Finish options-provider integration only after exact-SHA tests and live data validation.
3. Validate institutional activity sources, attribution and timestamp semantics.
4. Keep research signals, backtests and provider data clearly distinguished.
5. Do not add automated trading or make profitability claims.
## V2 draft update — 8 December 2026

- PR #31 remains a draft, separate from production. Premium dark/light shell, scanner coverage, options data-state handling, and local research activity are implemented.
- Main includes PR #30 cron-health reporting. The repository config declares weekday cron at 03:00 UTC (08:30 IST); actual execution history is not available in the browser activity log.
- The V2 activity view stores only the most recent 25 local request summaries, not portfolio balances, credentials, raw scan snapshots, or authenticated server-side cron history. Server persistence and paper simulation remain separate future work.
- Acceptance still requires protected-preview browser/device verification and exact-provider validation. No live orders or profitability claims.
- Research notebook: browser-local saved instruments, research notes, scanner save actions and links to existing research/chart pages; no brokerage activity or server synchronization. Browser acceptance requires add/edit/reload/remove checks in both themes and all supported viewport sizes.
- Command centre market breadth and equal-weight instrument heatmap: scanner-derived daily changes only, explicit missing data, snapshot age (not exchange freshness), filters and chart drill-down. No fabricated prices or sector weights.
- Expanded daily scanner/chart/search/notebook universe to 50 curated NSE equities (not official index membership). Historical backtest/opportunity scopes remain the 25 core equities plus their existing index scope. Daily scanner uses eight workers and a 48-second upstream scan budget; unprocessed symbols report errors, never fabricated prices. Provider-backed coverage still requires deployment verification.
- Market directory uses a paginated NSE equity-listing CSV endpoint with in-memory cache and explicit failure/stale status; directory coverage is independent of the 50-stock scanner. Full-universe background screening, BSE/SME ingestion and persistent snapshots remain unimplemented.
- IPO intelligence UI/API accepts a server-configured HTTPS JSON feed via IPO_RESEARCH_FEED_URL (array of name, exchange, opens, closes, priceLow, priceHigh, gmp, gmpSource, gmpAsOf). GMP is omitted if attribution or timestamp is absent. No verified feed is configured in this batch; no invented IPO records. Subscription, listing history and alerts remain future work.
- Default free IPO sources: ipos.markets public issue index (attributed curation; recent 45-day and upcoming dated IPOs), GMP Today CC BY 4.0 public sample (only sample issues, not full GMP coverage). Independent provider failure states, no approximate name merges, 5-minute response cache. Optional configured feed remains supported.
- IPO calendar now supports local search, board/status filters and 24-result pagination; populated responsive browser tests cover filters and no-match states.
- Vercel Hobby deployment failed at 13 serverless functions despite passing all 52 tests. Consolidated IPO and equity directory in one function, with a compatibility rewrite for /api/ipos. No paid upgrade or security changes.

- IPO active pipeline defaults to open/upcoming; archived historical financial profiles removed. Configured feeds receive date-derived status. Financial statement and prospectus enrichment remains unverified and is not fabricated.

- IPO detail includes issue timeline, subscription refresh, application counts and explicit partial/exchange-only book handling. Category bars omit unknown values rather than drawing a zero. Financial prospectus enrichment remains unverified.

## V2 draft update — 9 December 2026

- Global command search queries the existing NSE listing directory, merges curated fallback stocks, ranks exact matches, and provides keyboard-accessible workspace and stock-research navigation. Directory failures and cached data are explicit. This expands research discovery, not scanner or chart coverage. Browser regression checks exercise a non-curated ticker, keyboard selection, provider failure, and mobile navigation alongside existing responsive checks.

- Paper trading journal: manual long-equity hypothetical entry and exit, user-entered price/fees, exact-paise arithmetic, realized results only on closing, status filters and browser-local persistence. Corrupt storage is preserved and blocks writes; no broker, auto-fills, live marks, cash balance or performance forecast. Responsive populated/empty regression coverage across both themes.
- Chart research now supports exact eligible NSE EQ tickers beyond the 50 curated equities. A fresh NSE listing-file match is required before requesting unofficial chart prices; mismatched provider identities and unavailable listings fail explicitly. Directory and heatmap links can open verified non-curated equities, with latest candle time and retrieval time distinguished. The directory loader coalesces in-instance refreshes and throttles provider failures; chart and scanner coverage remain independent. Other series, BSE, unsupported ticker syntax and the full-universe background scanner remain out of scope.
- Restored the already-reviewed PR #30 cron health code on V2 (main remains unchanged), including HTTP failure for unusable coverage, explicit degraded status and no-store headers. Browser scan history now retains the newest usable validated scan for up to seven days, with exact theoretical risk assumptions. Restored results are labeled historical; failed or context-free requests cannot overwrite them, and exports remain disabled until a successful refresh. This is browser-local persistence, not a server database or evidence of scheduler execution.
- Research notebook now supports eligible NSE EQ directory listings outside the 50-stock curated scanner, with explicit listing snapshot date, direct save from directory, search, thesis status filters, and confirmation before removal. Stale directory results cannot create new non-curated entries. Existing curated notes retain their format; invalid saved data blocks mutations instead of being overwritten. Chart lookup still independently verifies listing eligibility. No cloud synchronization or trading execution.
- Market heatmap separates total listed instruments from usable quote coverage, includes unchanged and missing counts, source/retrieval/catalogue timestamps, accessible movement filters and bounded pagination. Reuses the shared NSE directory loader and coalesces per-scope quote requests; a failed quote refresh retains the last usable snapshot up to 24 hours, while first-run ALL NSE quote failures explicitly show directory-only data. Current quote coverage is still limited to Nifty Total Market for ALL NSE; no expanded price feed or BSE coverage is claimed.
- IPO offer research now requests the public ipos.markets per-issue JSON record independently of subscription data, verifies issue slug/name/dates, and displays attributed offer size, lot value, financial figures, use of proceeds, registrar/lead managers and official HTTPS filing links when supplied. Missing fields remain unavailable; financial period is not verified, and one-lot value is not a minimum application claim. Current open-issue records sampled on 9 December were sparse. No historical dataset imported, estimates invented, or financial recommendations generated.
- GMP sample coverage now attaches only unique matches across normalized full legal company name (terminal Ltd/Limited spelling only), board and exact offer dates. No fuzzy short-name matching or subscription/price overwrite. Sample median, validated range, reporting-tracker count, source link and feed timestamp are visible in the calendar and detail; standalone unmatched/old sample rows are labeled separately. Observations outside a 24-hour freshness window are withheld from the active calendar, and all GMP remains unofficial. Live source sample on 9 December was fetched and confirmed; no broader or paid GMP feed is claimed.

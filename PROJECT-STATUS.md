# Project Status — 30 November 2026

## Overall position

**Research baseline available** · **Trading-bot foundation in development** · **Historical validation not yet accepted** · **Paper trading not started** · **Live trading blocked**

This repository is currently a market-research and screening application. The approved direction is to develop a backtest-first automated trading system. The application must not place live orders at this stage.

## Delivery indicators

| Area | Status | Evidence / next action |
|---|---|---|
| Research UI, scanner and charts | READY for internal research | Present in main; data providers and outputs still require source-quality caveats |
| Existing daily opportunity strategies | IN DEV | Four strategy families exist; currently daily timeframe; complete cross-horizon validation remains |
| Existing historical backtester | IN DEV | Daily, long-only baseline with one open position, next-session entry, stop/target logic, cost estimate and accounting reconciliation; PR #25 adds source diagnostics, deterministic SHA-256 input fingerprints and an opt-in versioned snapshot of parsed simulator candles. Snapshots can be retained in browser IndexedDB (latest 10 / 64 MB) and exported as JSON. Local replay and cross-device JSON import are implemented with SHA-256 checksum and data-quality revalidation; schema migration and broader execution modelling remain open |
| Historical data integrity | IN TEST / GAP | PR #25 adds per-instrument source/adjustment reports and a hard failure for missing stock volume required by the relative-volume strategy. An NSE Capital Market scheduled-session calendar (2021–2026) is now wired into the Nifty history gate to detect missing index sessions. Latest checksum/replay verification run #213 completed successfully on 30 November 2026 on code head `2d791245d63cc93ee97a2490ccf3ca4c345f75b7`. It verifies stable input fingerprints, separate archive timestamp checksums, replay result parity, tamper rejection and survivorship-bias gating. A subsequent documentation-only source-audit commit is undergoing CI. The Vercel preview is blocked by the account's build-rate limit, not by an application build error. Official NSE notices reviewed for the annual holiday lists and documented special live sessions in 2024–2026. The 15 January 2026 Maharashtra election holiday and weekend live sessions on 20 January, 2 March and 18 May 2024, 1 February 2025 and 1 February 2026 are now included with regression tests. Current stock universe is not point-in-time; backtest ranking is blocked and scanner stock ordering is marked exploratory. This is still not a continuously updated exchange calendar; 2021–2023 ad-hoc session/closure notices and all intraday/session-specific semantics remain to be audited. Optional parsed-candle snapshots, local replay without a provider fetch, cross-device JSON import, SHA-256 checksum verification and per-instrument data-quality revalidation are implemented; corporate-action reconciliation and point-in-time universe source acquisition and validation remain open. Candidate [NSE Historical Membership](docs/POINT-IN-TIME-UNIVERSE-SOURCE-AUDIT.md) was audited but not integrated because its own validation artifacts and independent Nifty 500 sampling show material interval/cardinality drift. Strict NSE cash-market bhavcopy CSV parser and session-aware multi-file archive auditor are now added with date/data/duplicate diagnostics and regression tests, but they are not yet a downloader or backtest provider. The archive auditor separately reports session-file completeness and expected-symbol completeness; without a complete per-session authoritative symbol reference it remains overall LIMITED, never PASS. The NSE EOD pipeline is only a candidate pending row/session/corporate-action validation. Yahoo Finance remains unofficial and price adjustment unknown |
| Angel One options market data | IN DEV — DRAFT PR #11 | Existing branch work covers options chain/quotes/Greeks/history; not merged into main and does not place orders |
| Premium terminal UI | IN REVIEW — PR #10 | Existing open UI PR; keep separate from trading safety work |
| Futures simulation | PLANNED | Requires real contract history, expiry, lot-size, margin and rollover modelling |
| Options simulation | PLANNED | Requires contract-specific premium history and expiry-aware modelling |
| Market-regime engine | IN DEV — PARTIAL | Existing regime context is not yet a validated five-state regime classifier |
| Central portfolio risk manager | PLANNED | Build one risk authority shared by equity, futures and options |
| Paper execution / continuous monitor | PLANNED | Build only after historical backtest and risk foundation |
| Angel One order execution | BLOCKED / NOT STARTED | Do not confuse the existing market-data PR with broker order execution |
| Live trading | BLOCKED — NOT AUTHORIZED | Requires backtest acceptance, paper evidence, operational/security review and separate explicit approval |

## Phases

| Phase | Workstream | Status |
|---|---|---|
| 0 | Specification, safety boundary and delivery tracking | IN REVIEW — `feature/trading-bot-research-foundation` |
| 1 | Historical data foundation and data quality | IN TEST — missing-stock-volume validation is implemented; NSE scheduled-session calendar is integrated and passes CI #157; official subsequent-notice review found and corrected the 15 January 2026 Maharashtra municipal-election holiday omission, and documented weekend sessions for 2024–2026 have been added. Snapshot archive, JSON export, cross-device JSON import and local checksum-verified replay are implemented; historical point-in-time constituent data and special-session/unscheduled-closure handling remain open; the ranking gate explicitly blocks survivorship-biased stock results |
| 2 | Research-grade backtest engine | IN DEV — SHA-256 input fingerprints, opt-in browser-persisted parsed-candle snapshots, JSON export, cross-device import and checksum-verified replay implemented in PR #25; adverse fills, detailed costs and multi-position simulation remain planned |
| 3 | Strategy and regime research | IN DEV — partial daily equity baseline |
| 4 | Portfolio accounting and central risk manager | PLANNED |
| 5 | Paper trading and operational resilience | PLANNED |
| 6 | Angel One market-data completion and later order adapter | IN DEV for draft options data only; order adapter PLANNED |
| 7 | Live-readiness review | BLOCKED |

## Current repository evidence

- Default branch: `main`.
- Main branch CI run **#120** completed successfully on 30 November 2026. PR #25 verification run **#152** passed on code head `b88fc8f9` before the NSE session-calendar integration. PR #25 run **#156** failed at type-check due to one unused calendar import; the import was removed and run **#157** passed on the reviewed head. The subsequent NSE calendar audit then identified the missing 15 January 2026 holiday; the amendment and regression test are implemented. Vercel preview remains blocked by the build-rate limit. Vercel reports a preview build-rate-limit failure for this branch; it is a deployment quota issue, not a successful preview. The PR remains draft and unmerged, and production is unchanged.
- Draft PR #11: Angel One SmartAPI options data integration; no order placement.
- Open PR #10: premium market-terminal UI.
- The previous main status document referenced an older main commit for its deployment check. Verify the exact deployed production SHA separately; do not infer production health from CI alone.

## Immediate next actions

1. Review PR #25; keep it separate from `main` until reviewed and approved.
2. Complete the remaining 2021–2023 special-session audit and verify daily candle timestamps against the versioned NSE session calendar.
3. Acquire and reconcile an auditable point-in-time NSE constituent dataset plus delisted-security prices; the first free candidate was rejected for now (see source audit) and ranking eligibility remains blocked.
4. Expand the backtester with itemized fees/taxes, slippage sensitivity, liquidity/partial fills and multi-position portfolio accounting. Stop-gap and conservative target-gap fills are now explicit and unit-tested.
5. Add futures/options simulation only when contract-specific historical data is available.
6. Build a shared portfolio risk manager before paper execution; keep live broker order placement disabled.

## Status definitions

- **READY** — merged and supported by passing automated tests plus acceptance evidence.
- **IN DEV** — partial implementation exists or active implementation is underway.
- **IN TEST** — implementation exists and is being verified against stated criteria.
- **PLANNED** — scoped but not implemented.
- **BLOCKED** — intentionally unavailable pending a gate, dependency or explicit decision.

See [Trading Bot Implementation Plan](docs/TRADING-BOT-IMPLEMENTATION-PLAN.md) and [Backtest Validation Gates](docs/BACKTEST-VALIDATION-GATES.md).


## Command-center implementation update — 1 December 2026

A dedicated command-center workstream has been started on `feature/trading-bot-command-center`, based on the backtest-first foundation branch. It is intentionally not merged into `main`.

- The default landing view is now trading operations, not long-term stock research.
- The hero and navigation now communicate a backtest-first trading system.
- The command center separates market-data limitations, strategy development, historical backtesting and disabled execution.
- Direct actions lead to Historical Backtest, Strategy Lab and Opportunity Scanner.
- The safety boundary is explicit: no broker orders, paper execution not yet available, live trading disabled.
- The terminal defaults to dark mode with a new preference key so an old light-mode preference does not override the new default.
- Responsive layout rules were added for the command-center cards and navigation; further browser QA is required.

### Immediate engineering priorities

1. Run typecheck, unit tests and production build on the command-center branch; fix every regression before acceptance.
2. Review and improve the historical simulator: adverse gap fills, slippage/fees/taxes, liquidity and multi-position portfolio accounting.
3. Validate source data, corporate actions and point-in-time universe before treating any strategy ranking as decision-grade.
4. Implement a shared risk manager and deterministic paper-execution simulator only after the backtest acceptance gates are met.
5. Keep broker order placement and live execution disabled. No deployment quota or visual completion is a reason to bypass these gates.

### Acceptance caveat

The command-center UI is a navigation and status improvement, not evidence that the underlying trading system is validated. Existing Yahoo-derived history remains unofficial and limited; backtest results remain exploratory until source, survivorship, execution and out-of-sample gaps are closed.

- CI trigger coverage now includes stacked pull requests targeting the active development branch; the command-center PR must still pass its own verification before acceptance.


## Delivery control board — 1 December 2026

A follow-on implementation branch, `feature/trading-bot-delivery-control-center`, adds an evidence-based phase board to the command center and fixes desktop navigation clipping. The board intentionally uses named statuses and explicit exit criteria rather than invented percentage-complete figures.

- Phase 0 specification/safety: IN REVIEW.
- Phase 1 historical data: IN TEST with open source, point-in-time universe and corporate-action gaps.
- Phase 2 backtest engine: IN DEVELOPMENT; adverse fills, complete costs, liquidity and multi-position accounting remain open.
- Phase 3 strategy/regime validation: IN DEVELOPMENT; only the daily equity baseline is present.
- Phase 4 portfolio risk: PLANNED.
- Phase 5 paper trading: PLANNED and gated on historical validation.
- Phase 6 live readiness: BLOCKED; broker order placement is not authorized.

The command center is a delivery/status view, not evidence that these gates have passed. CI success is not a substitute for market-data, execution-model or profitability validation.


## NSE daily-data ingestion milestone — 1 December 2026

Added a deterministic batch adapter at `src/lib/nse-bhavcopy-ingestion.ts` on `feature/trading-bot-delivery-control-center`.

- Validates NSE archive filename dates against each CSV's row dates.
- Reuses the existing row parser and official scheduled-session archive audit.
- Produces chronologically ordered EQ-only OHLCV histories; other series are excluded from standard-equity candles.
- Keeps incomplete security-universe coverage at LIMITED and missing session files at FAIL.
- Adds four focused ingestion tests.

Still open: actual archive downloader, durable local archive, full multi-year NSE data reconciliation, dated expected-symbol lists, corporate-action adjusted prices, symbol continuity, delisted-security handling, and an independent index benchmark. No ingestion output is connected to the backtest yet.


### NSE data import workbench — 1 December 2026

A browser-local import screen is now available on the delivery-control branch under **Tools → Data workbench**. It accepts multiple user-supplied NSE daily Bhavcopy CSV files, applies 20 MB per-file / 50 MB per-batch limits, derives the audit window from recognized archive filenames, and runs the existing parser plus scheduled-session archive auditor. It displays session-file status separately from expected-symbol coverage, reports file-level and row-level parser issues, and exports a compact JSON audit report. Files are read in the browser and are not uploaded or persisted. The output is not connected to the backtest engine. Overall status remains LIMITED whenever independent expected-symbol membership has not been supplied; missing/unsupported sessions remain FAIL.

Next data milestone: durable versioned archive and authoritative per-session expected-symbol references. Then corporate-action adjustment, symbol continuity/delisted-security handling, and only then a separately validated backtest-provider adapter. The current import workbench is a validation utility, not a complete historical-data pipeline.


## NSE historical archive milestone — 1 December 2026

Implemented a versioned browser-local IndexedDB archive on `feature/trading-bot-delivery-control-center`.

- Persists original NSE Bhavcopy CSV files as Blobs, with per-file SHA-256 checksums.
- Stores the audit result, session-calendar version, importer version, date range, coverage states and row/candle summary alongside the original sources.
- Generates a deterministic SHA-256 archive ID from the date range, source filenames and file checksums; exact re-imports are idempotent.
- Provides archive listing, checksum-verified restore/reprocessing, per-file source export, audit-manifest export and explicit deletion.
- Checks browser quota before writes and requests persistent site storage after a successful user-initiated save when the browser supports it.
- No cloud storage, account, paid database or upload is used.

The archive is local to the browser profile/device. It can be removed by clearing site data, and browser persistence is not guaranteed. The manifest contains checksums and audit metadata; the original CSVs must also be kept as independent backups. Checksums prove byte consistency after import, not that the source file was genuinely published by NSE. The archive is not yet a backtest provider and does not apply corporate actions or point-in-time security membership.

Latest verified CI run #310: 97 tests passed, TypeScript passed and production build passed. PR check on the same head is running. Vercel preview remains a separate deployment gate and must be READY and browser-checked before merge.


## Point-in-time membership engineering milestone — 1 December 2026

Official-source review identifies a usable but labor-intensive primary-source path: current official index constituent CSV snapshots plus the dated Nifty Indices press-release archive and methodology/reconstitution calendar. The calendar states semi-annual broad-index reviews but also permits ad-hoc replacements for suspension, delisting and schemes of arrangement. The press-release archive has dated additions/removals/replacements and corporate-action notices. Licensing must be reviewed before redistribution because NSE Indices reserves rights in index composition and changes.

Added `src/lib/point-in-time-membership.ts` on the feature branch. It reverse-reconstructs constituent intervals from a dated baseline and ADD/REMOVE events, validates source URL domain/hash format, rejects contradictory/duplicate events and cardinality mismatches, marks unsupported coverage LIMITED, and always leaves ranking eligibility false. Nine tests cover the reconstruction and failure paths.

**No event ledger or historical universe has been imported yet.** The source coverage declaration, publisher bytes/checksums and event completeness still require a human-reviewed ingestion workbench. The two reviewed community candidates remain unaccepted; no reconstructed constituent data is used in backtests.


## Point-in-time membership evidence workbench — 1 December 2026

The Data workbench now includes a structured point-in-time index-membership workflow:

- Import a dated baseline constituent CSV (`SYMBOL` required; `SERIES`, when present, filters to EQ).
- Import a manually transcribed event ledger with one ADD/REMOVE row per index change, its effective date, and its source circular filename/title/official URL/publication date.
- Attach the original official PDF/HTML circular files. The browser computes SHA-256 directly over the baseline, ledger and every circular's original bytes, then binds each event row to the checksum for the named uploaded circular.
- Reconstruct historical membership by reversing later effective-date events from the dated baseline, with normalized half-open `[validFrom, validTo)` intervals.
- Check index IDs, dates, duplicates/conflicts, impossible reverse operations, official HTTPS source domains, declared coverage start and fixed-size index cardinality.
- Inspect reconstructed membership snapshots, intervals, source URL/checksum provenance and export a reconstruction JSON report.

A separate IndexedDB PIT archive stores the baseline CSV, event ledger, source circular files, checksums, configuration and reconstructed result. It has deterministic content-based archive IDs, exact-batch deduplication, quota headroom checks, persistent-storage request where supported, SHA-256-verified restore/reprocessing, original-file export, manifest export and explicit delete. All bytes remain in the browser profile; independent backups are necessary.

**What is not claimed:** the ledger is manually transcribed, no PDF OCR is performed, event completeness is not independently proven, a declared coverage start is a human attestation, and URL-domain plus SHA-256 checks do not prove publisher authenticity or data redistribution rights. The membership engine deliberately keeps `rankingEligible: false`. Historical prices for removed/delisted securities, corporate actions and symbol continuity remain outside this milestone. No constituent reconstruction is connected to the backtest provider.

Latest verified branch-head GitHub Actions run #368: TypeScript, all 119 tests and production build passed. The same head's push and pull-request checks both passed. Vercel deployment/browser acceptance remains a separate release gate.

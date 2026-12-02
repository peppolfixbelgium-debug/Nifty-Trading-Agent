# Backtest Validation Gates

Last updated: 30 November 2026

This document defines acceptance requirements for historical simulation. It does not claim that any strategy is profitable or ready for live deployment.

## Gate A — Dataset integrity

- Dataset snapshot and provider are identified for every run.
- Bars are sorted, deduplicated and validated for positive OHLC values and coherent high/low ranges.
- Timestamps use explicit timezone and exchange-session semantics.
- Current partial candles are excluded from completed-bar strategies.
- Missing bars, gaps, stale data and provider errors are visible in the report.
- Provider rows excluded by parsing are counted and disclosed; invalid price/volume values must not silently disappear from the quality report.
- Corporate actions and adjusted/unadjusted data treatment are explicit.
- Universe membership is point-in-time where the required history permits it; current-constituent-only tests are labelled for survivorship bias.
- If the required source data cannot support a credible test, the run is marked LIMITED or FAIL, not silently accepted.

## Gate B — No look-ahead and reproducibility

- Strategy decisions can only read data available at the decision timestamp.
- A completed-bar signal must execute at a subsequent eligible event/bar.
- Feature warm-up periods are excluded from scored results.
- Strategy rules and parameters are versioned and immutable within a run.
- Run configuration, source/version, date range and data snapshot identifier are persisted.
- Train/validation/final-test boundaries are chronologically ordered. Final-test observations cannot feed parameter tuning.

## Gate C — Execution realism

- Brokerage, exchange transaction charges, applicable taxes/levies, spread and slippage are itemized or clearly identified as estimates.
- Entry/exit pricing and order type assumptions are documented.
- Gap-through stops fill at the first realistically available price, not automatically at the stop trigger.
- If a bar touches both stop and target and no intrabar sequence is available, the adverse outcome is assumed.
- Volume/liquidity limits and partial fills are modelled or the limitation is explicit.
- Futures require contract-specific expiry, lot size, tick size, margin and rollover treatment.
- Options require contract-specific historical premium and expiry treatment. Greeks/IV must be timestamp-aligned if used. Live Greeks must never be backfilled into historical decisions.
- No synthetic derivative premium or proxy P&L is permitted.

## Gate D — Portfolio accounting and risk

- Cash, open positions, realized P&L, unrealized P&L, fees and equity reconcile.
- Position sizing respects risk budget, available cash, notional limits, lot size and margin.
- Portfolio risk considers concurrent positions and correlated exposure.
- Drawdown is computed from a correctly marked equity curve.
- Failed data, broker-state ambiguity or incomplete portfolio state must fail closed.
- The configured INR 1,000 planned risk budget is not described as a guaranteed maximum loss.

## Gate E — Research quality

- Report results by strategy, instrument class, holding horizon and market regime.
- Provide benchmark and no-trade comparisons.
- Provide in-sample, validation, holdout and walk-forward results separately.
- Show sensitivity to higher costs and adverse fills.
- Show trade distribution, expectancy, drawdown, win/loss, profit factor and time in market.
- Flag low sample size, concentrated profits, regime dependence and parameter instability.
- A minimum 30 closed trades and 10 holdout trades may be used as initial screening filters only. They are not sufficient evidence for a live deployment.

## Gate F — Release status

| Result | Meaning |
|---|---|
| PASS | All required checks for the declared simulation scope pass |
| LIMITED | The run is usable for exploration but has disclosed data/model limitations |
| FAIL | A critical integrity, accounting, timing or execution check failed |
| NOT RUN | No evidence has been produced |

A PASS is limited to the tested data, strategy, instruments, timeframe and assumptions. It is not a forecast or a live-trading authorization.


## Volume-dependent strategy input gate

For any strategy whose signal depends on relative volume, every stock candle in the evaluated history must contain a finite, non-negative volume observation. A missing stock volume value fails that instrument for the run; it must not be silently treated as a valid candle or simply cause the affected signal to disappear. Index volume may remain null when it is not used by the strategy or regime calculation. This requirement is distinct from malformed provider rows that were excluded during parsing, which are counted and surfaced as a separate warning.


## Exchange calendar amendment handling

A year-specific holiday circular is not sufficient by itself. Subsequent exchange notices can add weekday holidays, weekend live sessions, special sessions or extraordinary closures. The bundled calendar must record the exact circular sources and regression-test amended dates. A scheduled-session calendar does not establish intraday session boundaries or prove that a vendor's daily candle represents the correct session close. Until those semantics are verified, report the limitation and do not treat calendar PASS as source-data certification.


## Immutable input snapshot archive

When the user enables **Archive exact candle inputs**, the backtest response includes a versioned snapshot of the parsed daily candles supplied to the simulator, including instruments that were excluded, provider failures, skipped-row counts, per-instrument quality status, date range, run parameters, engine/strategy/validation versions and the NSE calendar version. Each candle is encoded as a compact six-value tuple (timestamp, OHLC, volume). Non-finite volume is preserved as an explicit sentinel rather than silently converted to null.

The application stores the opt-in archive in browser IndexedDB only: the latest 10 snapshots, up to 64 MB total and 24 MB per snapshot. A JSON export is offered so the user can retain a separate copy. There is no cloud persistence, server-side retention or automatic transfer to another device. Browser data can be cleared by the user or browser, so the JSON export is the durable backup.

The snapshot is an archive of the **parsed simulator inputs**, not the raw Yahoo response. Provider rows skipped before parsing are represented by counts, not copied raw records. The Local archive UI can replay a snapshot already stored in this browser through the same deterministic simulator. The replay endpoint validates the snapshot format/version, source/calendar, candle structure, recorded data-quality status and SHA-256 input fingerprint before recomputing the result without a market-data fetch. It does not place orders. The UI now also accepts exported JSON snapshots (up to 4 MB) from another browser/device, validates and replays them, then optionally stores them in the current browser archive. Snapshot schema migration, corporate-action reconciliation and point-in-time universe membership remain open gates.

An archived input set does not upgrade the trust level of its source. Yahoo Finance remains unofficial in this implementation, price adjustment remains unknown, and the snapshot cannot prove official-source accuracy or correct historical corporate-action treatment.


## Point-in-time universe gate

The current equity backtester uses a fixed present-day 25-stock screening list over the requested historical window. It does not reconstruct historical index constituents, delisted stocks or date-specific membership changes. This creates survivorship-bias risk and can overstate historical strategy quality.

Accordingly, stock backtest coverage now records an explicit point-in-time-universe blocker and **ranking eligibility is forced false**, even when candle structure, calendar coverage and trade-count checks otherwise pass. The stock opportunity scanner marks stock-containing scans as LIMITED, labels candidate ordering as exploratory and carries a per-candidate survivorship-bias caveat. Index-only scans are not blocked by this specific stock-membership limitation.

This is a deliberate research gate, not a simulator failure. Restore ranking eligibility only after integrating a dated, auditable historical constituent/security-master source with delisted names and membership effective dates.


The bundled Capital Market calendar is now version `nse-cm-scheduled-calendar-2021-2026-v3`. In addition to the annual holiday circulars, the source list directly includes NSE's Muhurat-session circulars: [CMTR50050 (4 November 2021)](https://nsearchives.nseindia.com/content/circulars/CMTR50050.pdf), [CMTR54023 (24 October 2022)](https://nsearchives.nseindia.com/content/circulars/CMTR54023.pdf) and [CMTR59124 (12 November 2023)](https://nsearchives.nseindia.com/content/circulars/CMTR59124.pdf). The 2023 session was a Sunday live session and has a dedicated regression test. This improves the source trail for those Muhurat overrides; it does not close the broader audit of every ad-hoc session, unscheduled closure or intraday timing amendment.


## NSE cash-market CSV parser foundation

`src/lib/nse-bhavcopy.ts` parses the NSE `sec_bhavdata_full` schema without a new dependency. It checks the required header, optional expected file date, one-session-per-file consistency, supported cash-market series, OHLC relationships, volume and trade-count integer constraints, rupee turnover conversion and optional delivery metrics. Exact duplicates are reported and make the result LIMITED; conflicting symbol/series/date prices are excluded and make the file FAIL.

This parser is not yet connected to a market-data fetcher or the backtest engine. It does not adjust corporate actions, prove full date coverage or supply the Nifty index series. Do not treat parsed rows as ranking-grade historical data until those additional controls and full-archive tests exist.


A companion `src/lib/nse-bhavcopy-archive.ts` aggregates per-file parser reports and checks that every scheduled session in the requested period has exactly one file. It uses the bundled NSE calendar, so special weekend live sessions are required while ordinary weekend files are flagged as unexpected. Missing sessions, unexpected dates, duplicate file dates, parser failures and unsupported calendar ranges prevent a PASS. This audits a supplied set of parsed files; it does not fetch files or prove that the underlying archive itself is complete.


The multi-file archive auditor separates `sessionFileStatus` from `universeCoverageStatus`. A full archive result cannot be PASS unless every scheduled exchange session has exactly one clean file **and** an authoritative, valid, unique expected-symbol set has been supplied for every session with exact row-symbol equality. When no such symbol reference is supplied, the session-file result may PASS but the overall archive result remains LIMITED / `NOT_ASSESSED` for universe coverage. This prevents a one-row-per-day fixture or a structurally valid but truncated file from being called a complete market archive.


## Daily-bar gap execution model

The daily simulator resolves stop/target exits through `src/lib/execution-model.ts`:

- A long stop-market exit that gaps below the stop fills at the session open, reflecting adverse price movement.
- A target gap is credited at the target limit rather than the more favorable opening price, avoiding assumed price improvement.
- If both stop and target are touched within one OHLC bar and intraday sequencing is unavailable, the stop is assumed first.
- Malformed OHLC bars fail closed in the exit resolver.

These rules are unit-tested. They improve the daily-bar execution assumption but do not model intraday order-book liquidity, queue priority, partial fills, bid/ask spread or variable slippage. The existing all-in basis-point cost remains an estimate, not an itemized statutory/broker fee calculation.

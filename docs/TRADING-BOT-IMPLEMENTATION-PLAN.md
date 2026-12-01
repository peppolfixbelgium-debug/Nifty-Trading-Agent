# Trading Bot Implementation Plan

Last updated: 30 November 2026  
Target repository: `Nifty-Trading-Agent`  
Delivery principle: **historical research first, validated simulation second, paper trading third, and live trading only after a separate decision.**

## 1. Product objective

Evolve the existing research and screening application into a research-led, risk-first automated trading system for Indian markets. The application must first demonstrate that its strategies remain credible when tested on historical data with realistic costs, contract specifications, execution assumptions and out-of-sample validation.

The approved end goal is automated trading through Angel One. That end goal is **not permission to place live orders now**. The first release target is a backtesting and research system. Live execution remains disabled until a separate go/no-go review.

## 2. Locked user requirements

| Setting | Approved requirement |
|---|---|
| Geography | India |
| Exchanges | NSE and BSE |
| Instruments | Cash equities, futures and options |
| Starting research capital | INR 100,000 |
| Planned risk budget per trade | 1% of configured capital (INR 1,000 at the initial capital setting) |
| Holding periods | Intraday, swing and positional |
| Target broker | Angel One |
| Capital allocation | Dynamic and risk-adjusted; unused cash is acceptable |
| Monitoring target | Continuous during Indian market hours, once the paper-trading service exists |
| End-state trade execution | Automatic |
| Strategy changes | Mandatory user approval |
| Risk-limit changes | Mandatory user approval |
| Initial operating mode | Historical research / backtest only |
| Paid dependencies | None without explicit user approval |

Risk percentages and portfolio limits are configurable research assumptions, not proof that losses can be capped at those values. Stop orders can slip or gap through their trigger price.

## 3. Operating modes and safety boundary

The platform must distinguish these modes:

1. **RESEARCH** — market data, charts, scanners and signal inspection. No simulated or real orders.
2. **BACKTEST** — deterministic historical simulations on timestamped datasets. No broker order calls.
3. **PAPER** — forward market monitoring with simulated order acknowledgements and fills. No real orders.
4. **LIVE** — broker order placement. Not in scope for the current build and must remain disabled.

Every mode must be explicit in configuration and visible in the interface. Until the live-readiness gate is separately approved, no API route, UI action, cron job or background worker may place a live order. A broker quote/data adapter must not be treated as an execution adapter.

The eventual live mode must require all of the following: a server-side feature flag, an explicit activation workflow, a persisted risk state, an active kill switch, verified broker identity/session, current instrument metadata, order reconciliation, and a user-approved deployment decision. It must fail closed if any required condition is absent.

## 4. Current baseline (verified against main and open PRs)

| Capability | Current evidence | Current status |
|---|---|---|
| Research UI, stock scanning and charts | Existing application in main | READY for internal research; provider limitations remain |
| Opportunity scanner | Four daily strategy families and 60/20/20 data split in existing code | EXISTING BASELINE; validation still required |
| Historical backtest | Daily candles, next-session entry, stop/target logic, one open position, cost estimate, equity curve and accounting reconciliation | EXISTING BASELINE; not yet a multi-asset portfolio simulator |
| Historical data | Yahoo Finance chart endpoint currently supplies the backtest data | LIMITED / TEST REQUIRED; unofficial source, do not treat as exchange-certified |
| Angel One options data | Draft PR #11 contains options-chain, quote, Greeks and option-history work | IN DEVELOPMENT on an unmerged PR; market-data only, no order placement |
| Premium terminal UI | Open PR #10 | IN REVIEW; unrelated to the trading-bot safety foundation |
| Futures historical simulation | No complete contract-aware engine verified | PLANNED |
| Options historical simulation | No complete contract-specific, expiry-aware engine verified | PLANNED |
| Portfolio-level risk service | Not present as a central order gate | PLANNED |
| Paper execution and continuous worker | Not verified as implemented | PLANNED |
| Angel One order execution | Not verified as implemented | BLOCKED / NOT STARTED |
| Live trading | Not authorized | BLOCKED |

Do not mark a feature READY merely because a route, UI panel or draft PR exists. READY requires merged code, passing automated tests and documented acceptance evidence.

## 5. Delivery phases and status board

Status vocabulary:
- **READY** — merged and supported by passing tests / acceptance evidence.
- **IN DEV** — implementation is underway or a partial baseline exists.
- **IN TEST** — implementation exists and is being verified against named criteria.
- **PLANNED** — scoped but implementation has not started.
- **BLOCKED** — intentionally unavailable pending a decision, dependency or safety gate.

| Phase | Scope | Initial status | Exit criteria |
|---|---|---|---|
| 0. Governance and specification | Operating modes, risk principles, statuses, acceptance gates | IN REVIEW on `feature/trading-bot-research-foundation` | Specification merged; no live capability exposed |
| 1. Historical data foundation | Canonical market-data contract, source metadata, timestamp/session validation, corporate actions, instrument identity and quality report | IN DEV (structural validator wired into the daily backtest input with per-symbol source metadata and skipped-row diagnostics in PR #25; reproducible snapshots, point-in-time universe and session coverage remain planned) | Reproducible datasets; missing/stale/adjusted data surfaced; source rights and limitations documented |
| 2. Research-grade backtest engine | Shared simulator, deterministic runs, realistic fills/costs, equity curve, trade ledger, benchmark and reproducible reports | IN DEV (PR #25 adds input fingerprint/run metadata; data snapshots, full costs and adverse-fill modelling remain open) | Tests pass; accounting reconciles; no look-ahead; realistic assumptions documented |
| 3. Strategy and market-regime research | Separate equity/futures/options strategy modules; intraday/swing/positional horizons; regime classification; versioned rules | IN DEV (four daily equity strategies exist; full regime engine does not) | Fixed rules, walk-forward and untouched holdout evidence per strategy/instrument/horizon |
| 4. Portfolio and risk control | Shared capital ledger, exposure, correlation, margin, position sizing, drawdown and daily loss brakes | PLANNED | Deterministic risk decisions and fail-closed tests across all instruments |
| 5. Paper trading | Continuous market-hours monitor, simulated broker, fill/slippage model, state persistence and audit log | PLANNED | Operational rehearsal, reconciliation, failure recovery and minimum paper evidence reviewed |
| 6. Angel One connectivity | Reuse/complete market-data work; separately design and test order adapter, authentication and reconciliation | IN DEV for options data only (draft PR #11); order execution PLANNED | Exact-provider acceptance, no secret exposure, contract tests and broker failure tests |
| 7. Live-readiness decision | Independent review of evidence, operational controls, applicable broker/exchange rules and explicit user approval | BLOCKED | Separate go/no-go decision; live mode remains disabled until approved |

### Work order

1. Close the data-quality and historical dataset gaps before adding strategy complexity.
2. Establish deterministic backtest contracts and improve the existing simulator.
3. Validate strategies independently; do not optimize thresholds on the final holdout.
4. Implement a central portfolio risk service before any paper order routing.
5. Build paper execution and operational recovery.
6. Only then complete broker order execution. The existing Angel One options-data PR is not an order-routing foundation by itself.

## 6. Historical data and research requirements

Every historical bar and instrument record used by a run must preserve, where available:

- Provider and source identifier.
- Exchange, segment, symbol, instrument token / contract identifier.
- Interval and timezone (Indian market timestamps must be handled consistently).
- Bar start/end or timestamp semantics.
- Retrieval time and dataset version / checksum.
- Adjusted versus unadjusted price treatment.
- Missing bars, duplicate bars, stale records and provider errors.
- Instrument listing/delisting dates and point-in-time universe membership.
- Corporate actions and contract expiry/roll metadata where applicable.

The current Yahoo Finance source is an unofficial research feed. It may be useful for exploratory daily equity tests but cannot be assumed complete, timely, correctly adjusted or suitable for all instruments. Data licensing, reproducibility and provider coverage must be checked before using a feed as an authoritative source.

Do not simulate futures or options by applying a cash-equity/index signal to a proxy price. Derivative simulations require actual contract identity, expiry, lot size, tick size, trading hours, margin assumptions and contract-specific price history. If reliable historical contract data is unavailable, mark the instrument/period unsupported rather than fabricate or infer premiums.

## 7. Strategy governance

- Keep rules pre-registered and versioned.
- Record indicator inputs, signal timestamp, decision timestamp and eligible data timestamp.
- Calculate signals only from information available at that time.
- Preserve training, validation and final test windows. The final test must not be used to tune parameters.
- Compare each strategy against a suitable benchmark and a no-trade baseline.
- Report performance by instrument type, strategy, holding horizon, market regime and calendar period.
- Include losing periods, drawdowns, trade count, average win/loss, expectancy, profit factor, turnover and costs.
- No automatic strategy or parameter changes. A proposed change must show its diff, reason, validation evidence and require user approval.

A minimum trade-count filter is only a screening guardrail. It does not establish statistical significance or future profitability.

## 8. Initial risk assumptions for research

The approved user setting is 1% planned risk per trade, initially INR 1,000 on INR 100,000 capital. The following additional values are **provisional research controls**, not approved live limits:

| Provisional control | Research value | Required next step |
|---|---:|---|
| Daily loss brake | 3% | Validate portfolio and intraday loss semantics |
| Maximum drawdown stop | 15% | Stress-test and review before any paper/live use |
| Concurrent open positions | 3 | Test concentration and correlated exposures |
| Per-position notional ceiling | To be designed | Account for instrument, leverage and liquidity |
| Options maximum loss | Defined-risk only initially | Model spread legs, expiry and assignment/settlement exposure |
| Futures margin buffer | To be designed | Use broker/exchange margin data and stress buffer |

Risk must be measured at portfolio level, not independently in three strategy modules. The risk service must account for open risk, correlated exposures, available cash, margin, contract lot size, leverage, trading costs and gap/slippage risk. It must reject orders when data or state is stale, incomplete or inconsistent.

## 9. Required engineering controls

- No live broker order endpoint during research/backtest phases.
- No credentials in source control or browser bundles.
- Idempotency keys and duplicate-order protection in any future execution design.
- Persist order intent, broker response, fills, positions and reconciliation results.
- Treat timeout as an unknown order state until reconciled; never blindly resubmit.
- Handle partial fills, rejection, cancellation and websocket disconnects.
- Persistent kill switch and fail-closed recovery.
- All timestamps stored consistently and displayed in Asia/Kolkata where relevant.
- Separate a persistent worker from the Vercel dashboard/API layer for future continuous monitoring; do not rely on serverless request lifetime as a market-hours trading loop.

## 10. Definition of done for historical backtesting

A backtest release is not accepted unless:

1. It is reproducible from a recorded data snapshot, strategy version and configuration.
2. There is no look-ahead, survivorship leakage or accidental future-data access.
3. Entry and exit timing is explicit; a signal on a completed bar cannot fill at that same completed close unless the model proves that execution rule.
4. Costs include a documented estimate for brokerage, exchange charges, taxes/levies, spread and slippage where applicable. Unknown costs are shown as limitations, not silently set to zero.
5. Gap-through stops and ambiguous OHLC bars use documented adverse assumptions.
6. Corporate actions, symbol changes, delistings, expiry and roll rules are handled or the affected test is excluded.
7. Cash, positions, realized/unrealized P&L, costs and equity curve reconcile within a stated tolerance.
8. Out-of-sample and walk-forward results are reported separately from in-sample results.
9. Results include benchmarks, trade count, drawdown, expectancy, profit factor and cost sensitivity.
10. Automated tests cover normal cases, boundary cases, missing data and adverse execution cases.

The existing 30-trade / 10-holdout-trade thresholds may be retained as preliminary ranking filters, but they are not a live-readiness criterion. Paper and live decisions require broader evidence and human review.

## 11. Deployment rule

The current objective is to build a research and simulation bot only. Do not enable live trading, add automatic order placement to existing routes, or represent paper results as realized performance. A future live capability requires a distinct review and explicit user authorization after historical and paper validation.

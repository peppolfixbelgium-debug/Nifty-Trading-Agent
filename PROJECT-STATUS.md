# Project Status — 30 November 2026

## Overall position

**Research baseline available** · **Trading-bot foundation in development** · **Historical validation not yet accepted** · **Paper trading not started** · **Live trading blocked**

This repository is currently a market-research and screening application. The approved direction is to develop a backtest-first automated trading system. The application must not place live orders at this stage.

## Delivery indicators

| Area | Status | Evidence / next action |
|---|---|---|
| Research UI, scanner and charts | READY for internal research | Present in main; data providers and outputs still require source-quality caveats |
| Existing daily opportunity strategies | IN DEV | Four strategy families exist; currently daily timeframe; complete cross-horizon validation remains |
| Existing historical backtester | IN DEV | Daily, long-only baseline with one open position, next-session entry, stop/target logic, cost estimate and accounting reconciliation; PR #25 adds source diagnostics and deterministic SHA-256 input fingerprints. Persistent dataset snapshots and broader execution modelling remain open |
| Historical data integrity | IN TEST / GAP | PR #25 adds per-instrument source/adjustment reports, malformed-row counts, and a hard failure for missing stock volume required by the relative-volume strategy (Nifty index volume remains optional). Structural tests pass CI #152 on `b88fc8f`; Yahoo Finance remains unofficial and price adjustment is unknown. Persistent snapshots, corporate-action reconciliation, point-in-time universe and exchange-session coverage remain open |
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
| 1 | Historical data foundation and data quality | IN DEV — structural-validation slice IN TEST (PR #25; CI #152 passed on `b88fc8f`); missing stock volume is now a hard failure for volume-dependent strategies. Persistent snapshots, point-in-time universe and exchange-session calendar remain planned |
| 2 | Research-grade backtest engine | IN DEV — SHA-256 input fingerprint/run metadata implemented in PR #25; persisted datasets, adverse fills, detailed costs and multi-position simulation remain planned |
| 3 | Strategy and regime research | IN DEV — partial daily equity baseline |
| 4 | Portfolio accounting and central risk manager | PLANNED |
| 5 | Paper trading and operational resilience | PLANNED |
| 6 | Angel One market-data completion and later order adapter | IN DEV for draft options data only; order adapter PLANNED |
| 7 | Live-readiness review | BLOCKED |

## Current repository evidence

- Default branch: `main`.
- Main branch CI run **#120** completed successfully on 30 November 2026. PR #25 verification run **#152** passed against code head `b88fc8f9`; it covers the missing-stock-volume validation, fingerprint versioning, per-instrument data-quality UI and full type-check/test/build/dependency-audit workflow. The matching Vercel preview is still queued; this is not a production deployment and the PR remains unmerged.
- Draft PR #11: Angel One SmartAPI options data integration; no order placement.
- Open PR #10: premium market-terminal UI.
- The previous main status document referenced an older main commit for its deployment check. Verify the exact deployed production SHA separately; do not infer production health from CI alone.

## Immediate next actions

1. Review PR #25; keep it separate from `main` until reviewed and approved.
2. Add immutable/versioned historical dataset snapshots and a reliable market-session calendar.
3. Verify corporate-action treatment and point-in-time universe membership.
4. Expand the backtester with gap/slippage, liquidity, realistic costs and multi-position portfolio accounting.
5. Add futures/options simulation only when contract-specific historical data is available.
6. Build a shared portfolio risk manager before paper execution; keep live broker order placement disabled.

## Status definitions

- **READY** — merged and supported by passing automated tests plus acceptance evidence.
- **IN DEV** — partial implementation exists or active implementation is underway.
- **IN TEST** — implementation exists and is being verified against stated criteria.
- **PLANNED** — scoped but not implemented.
- **BLOCKED** — intentionally unavailable pending a gate, dependency or explicit decision.

See [Trading Bot Implementation Plan](docs/TRADING-BOT-IMPLEMENTATION-PLAN.md) and [Backtest Validation Gates](docs/BACKTEST-VALIDATION-GATES.md).

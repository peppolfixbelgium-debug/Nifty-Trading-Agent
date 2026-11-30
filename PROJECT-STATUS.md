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
# NSE official MCP — learning applied, data not connected

Vetted 2026-12-22 from NSE's official page (https://www.nseindia.com/nse-mcp):
two free Streamable HTTP MCP servers, no account/API key — `nse-bhavcopy`
(end-of-day, 3,500+ equities, 5 years) and `cm-market` (cash-market snapshot
delayed 1–3 minutes, no tick/order book).

## Why this app does not connect to them

NSE's disclaimer limits the data to informational/educational use: not
real-time trading, not investment advice, not commercial products, no
commercial exploitation, no AI training/fine-tuning on the data, no warranty.
This is a public web app, so embedding MCP responses would risk breaching
those terms. Personal research use in a private assistant is a separate,
owner-approved decision; it is not wired into this repo.

## Discipline applied instead (`src/lib/source-governance.ts`)

- Delay labels: end-of-day / delayed snapshot / provider snapshot are named
  honestly; delayed data is never called "live".
- Corporate actions: chart prices carry `priceAdjustment: "unknown"` and
  `corporateActionsChecked: false`; UI tells users to check official NSE
  corporate actions before comparing long ranges (splits/bonuses can look
  like crashes in unadjusted series).
- Soft errors: HTTP 200 payloads with an `error` key fail closed instead of
  charting empty/garbage data.
- Date roll: requested vs returned session dates are compared; holiday
  requests that roll to the previous trading day produce a warning.
  Bhavcopy heatmap already validates the report's DATE1 exactly.
- Units: lakh/crore conversion is explicit; volume unit is labelled
  (shares vs index units, provider-reported).
- Cache: chart cache hits are flagged `cached: true` with retrieval time;
  EOD data may be cached, snapshots must show delay + as-of IST.
- Read-only always: no broker/exchange keys, no order placement, no
  auto-trading, no profit claims. Research/education only.

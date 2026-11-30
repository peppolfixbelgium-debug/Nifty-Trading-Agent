# Point-in-time NSE universe source audit

**Decision: do not integrate this dataset into the backtest yet. Keep the survivorship-bias ranking gate closed.**

Audit date: 30 November 2026

## Candidate reviewed

Repository: [aditya-jha/nse-historical-membership](https://github.com/aditya-jha/nse-historical-membership)

Relevant artifacts reviewed:

- [Repository README](https://github.com/aditya-jha/nse-historical-membership/blob/main/README.md)
- [Index-membership README](https://github.com/aditya-jha/nse-historical-membership/blob/main/index_history/README.md)
- [Shipped membership intervals](https://github.com/aditya-jha/nse-historical-membership/blob/main/index_history/data/index_membership_history.csv)
- [Rename overrides](https://github.com/aditya-jha/nse-historical-membership/blob/main/index_history/data/manual_overrides/symbol_renames.json)
- [Latest validation report](https://github.com/aditya-jha/nse-historical-membership/blob/main/index_history/docs/validation_report.md)
- [Validation implementation](https://github.com/aditya-jha/nse-historical-membership/blob/main/index_history/code/validate.py)
- [Data license declaration](https://github.com/aditya-jha/nse-historical-membership/blob/main/LICENSE-DATA)

The candidate is promising from a cost and reuse perspective. Its README describes 41 equity indices and 6,670 membership intervals, with data through 13 October 2026 and a validation report dated 2 November 2026. Its repository advertises MIT for code and CC0 1.0 for data. The CC0 declaration is the repository author's dedication of the contributed data; it does not change the ownership or status of NSE trademarks or raw NSE source documents.

## Validation evidence and gaps

The candidate's own README reports 29/29 famous-transition checks passing and 0/41 mismatches against its current published index snapshots. Those are useful checks, but they do not prove complete historical accuracy.

The same repository's 2 November 2026 validation report records:

- 13 of 20 internal-consistency invariants fail on at least some sampled dates.
- 604 of 974 fixed-size-index cardinality checks fail across the full dataset.
- Nifty 500 alone has 44 cardinality failures in the report.
- Its own validation report describes Nifty Next 50 as outside Nifty 100 on all 20 sampled dates, with up to five extra members on 1 January 2020.
- Other reported subset problems include Nifty Midcap 150 versus Nifty 500 (17/20 sampled dates), Nifty Smallcap 250 versus Nifty 500 (12/20), Nifty Energy versus Nifty 500 (16/20), and Nifty PSU Bank versus Nifty 500 (18/20).

The README narrative says broad-index cardinality is clean from April 2018 onward and that most cardinality drift is pre-2018. That summary does not match the shipped Nifty 500 intervals when independently sampled with the repository's own symbol-rename canonicalization.

## Independent Nifty 500 sample

I loaded the candidate's Nifty 500 interval rows and its 38 symbol-rename mappings, then applied the repository's half-open membership rule:

`valid_from <= sample_date` and (`valid_to` is null or `valid_to > sample_date`).

Across 40 quarterly sample dates from 1 January 2017 through 1 October 2026:

- Only 7 of 40 sample dates contained exactly 500 canonicalized members.
- Counts ranged from 498 to 504.
- 33 of the 40 samples did not contain exactly 500 members.

This is a focused cardinality spot-check, not a full reconstruction or a claim that every interval is wrong. It is enough to reject this file as an unquestioned ranking-grade universe input. The discrepancy between the README's “clean 2018+” summary and the independently sampled rows needs upstream reconciliation.

## Consequence for this application

The candidate is **not copied into this repository or used in the backtest**. Its self-declared CC0 data license does not cure source-data quality gaps.

The current backtester also fetches prices for a fixed list of 25 current stocks. A membership interval file alone is insufficient: a defensible point-in-time strategy backtest also needs historical prices for all eligible constituents, names removed from the index, delisted securities where relevant, symbol/merger continuity and corporate-action treatment. Otherwise a historical universe filter can still exclude failed or delisted securities.

The code therefore retains the explicit gate:

- Stock backtest ranking eligibility remains false until a dated historical universe and its complete price coverage are integrated and validated.
- Stock opportunity-scanner ordering remains exploratory and coverage remains LIMITED.
- Index-only research is not blocked by this specific stock-membership limitation, but still carries the separate Yahoo-source and adjustment caveats.

## Re-entry criteria

Reconsider a free source only after its intervals can be independently reconciled against dated NSE constituent files / press releases, its cardinality and subset invariants pass over the entire requested period, symbol renames and corporate actions are versioned, and the backtest can retrieve prices for removed/delisted as well as current constituents. Keep provenance and source versions in the snapshot fingerprint.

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


## Adjacent NSE EOD price pipeline reviewed

The same candidate repository also contains an [NSE EOD cash-market pipeline](https://github.com/aditya-jha/nse-historical-membership/tree/main/nse_eod) that is worth revisiting as a possible free replacement for the current unofficial Yahoo stock-price source.

The pipeline documentation describes the official NSE daily `sec_bhavdata_full_DDMMYYYY.csv` archive endpoint, with OHLC, volume, turnover and trade counts for the cash-market universe (EQ/SME/T2T series), for 1 January 2020 onward. Data is **not committed** to the candidate repository; users must fetch the daily files and build a local Parquet/CSV dataset (the repository estimates roughly half a gigabyte).

The current pipeline is not ready to adopt as-is:

- Its fetch date iterator yields weekdays only. NSE's occasional Saturday/Sunday live sessions are therefore missed unless the downloader is extended using the audited special-session calendar.
- The normalizer skips malformed rows on `ValueError` / `IndexError` and skips files with an unexpected schema. It reports skipped files but does not produce a durable row-level rejection ledger.
- Duplicate `symbol/date/series` rows are dropped during consolidation without a conflict report proving that duplicate prices agree.
- The adjacent PR download includes a corporate-action (`bc`) file, but the documented daily OHLC output remains the raw bhavcopy prices. Corporate-action presence is not equivalent to a split/bonus/de-merger-adjusted backtest series.
- The daily equity bhavcopy does not supply Nifty index OHLC; a separate index-data source is still needed for a benchmark/regime input.
- The repository's supported 2020-onward price window is useful for a five-year cash-market history, but does not on its own supply historical index membership or guarantee coverage for all pre-listing/delisted instruments.

This source is a stronger provenance candidate than the current Yahoo chart endpoint because the raw daily files originate from NSE's published exchange archive. However, the current script is a **candidate ingestion pipeline**, not a verified production data adapter. Before integrating it, add weekend special-session fetching, a per-file and per-row validation ledger, conflict-aware duplicate handling, official session coverage reconciliation, corporate-action-adjusted price construction, and an independently sourced index series. Do not let the presence of the NSE endpoint alone unlock strategy ranking.


## Parser foundation added to this application

The feature branch now includes `src/lib/nse-bhavcopy.ts`, a dependency-free TypeScript parser for NSE's `sec_bhavdata_full` cash-market CSV schema. It validates the required columns, expected session date, supported series, finite and internally consistent OHLC values, non-negative integer volume/trade counts, turnover conversion from lacs to rupees and optional delivery fields. It reports rejected and ignored rows, detects identical duplicates and fails the affected key on conflicting duplicate prices.

Regression coverage is in `tests/nse-bhavcopy.test.ts`. This parser is **not yet a downloader, persistent dataset store or backtest provider**. It has not yet been run against the full multi-year NSE archive. A companion `src/lib/nse-bhavcopy-archive.ts` now audits one-file-per-session completeness against the bundled NSE calendar and rejects missing sessions, unexpected dates, duplicate file dates, parser failures and unsupported date ranges. Regression tests include the 20 January 2024 Saturday live session. The archive auditor deliberately returns overall LIMITED when no complete, unique per-session expected-symbol list is supplied, even if every session file is present and parses cleanly. It reports session-file coverage separately from security-universe coverage; PASS requires both. An incomplete/blank/duplicate expected-symbol list remains NOT_ASSESSED. These are ingestion building blocks only; the EOD source's actual weekend fetching, archive completeness, row-level reconciliation, adjusted-price generation and benchmark-index source remain open.


## Deterministic batch-ingestion adapter added

The application now has `src/lib/nse-bhavcopy-ingestion.ts`, a deterministic batch adapter over the parser and archive auditor:

- Extracts and validates the expected session date from NSE's `sec_bhavdata_full_DDMMYYYY.csv` filename.
- Parses a batch of supplied daily CSV contents and enforces filename-to-row date consistency.
- Runs the archive session-file audit across the requested period; missing sessions, duplicate file dates, malformed files and unsupported calendar ranges remain failures.
- Builds chronologically sorted daily OHLCV histories from EQ-series rows only. Other accepted series remain in the source-file audit but are not silently mixed into ordinary equity histories.
- Keeps overall status LIMITED when session files parse but expected per-session symbol membership has not been independently supplied and reconciled.

Four focused regression tests cover filename/date handling, multi-session EQ conversion, missing session detection and filename/content date mismatch.

This is not yet a downloader, persistent archive, adjusted-price engine, or backtest provider. It does not claim full NSE-universe completeness. Corporate actions, symbol continuity, historical membership and a separately verified index benchmark remain hard gates.


## Import workbench implementation — 1 December 2026

A browser-local workbench is now exposed at Tools → Data workbench in the application. It accepts batches of user-selected official NSE daily Bhavcopy CSV files, derives a candidate audit window from archive filenames, applies file/batch size limits, runs the parser and session-aware archive audit, exposes row-level issues per file, and exports a compact JSON audit report. File contents are read in browser memory only; there is no server upload, durable storage, or backtest integration. The UI intentionally keeps session-file completeness distinct from expected-symbol completeness and does not promote a session-only pass into full universe PASS.

Operational caveat: the calendar is bundled and finite. For any requested period outside its supported range, the audit must fail closed. Manual file upload also does not prove that the selected source files are authentic or complete; provenance verification and authoritative expected-symbol lists remain separate work.


## Local versioned raw-source archive — 1 December 2026

The delivery-control branch now stores user-imported NSE Bhavcopy files in a separate IndexedDB database named `nifty-trading-agent-nse-historical-archive`. Each batch includes original CSV Blobs, SHA-256 file checksums, a deterministic batch fingerprint, audit metadata, session-calendar version and importer version. The UI supports exact-batch deduplication, checksum-verified restore/reprocessing, manifest export, individual source-file export and explicit deletion.

This is browser-profile-local storage, not a cloud backup or shared archive. Browser quota and persistence are browser-controlled; independent backups remain necessary. File checksums establish byte integrity after import, not publisher authenticity. The archive retains raw source data and rebuilds parsed candles on restore; it does not claim corporate-action adjustment, point-in-time universe completeness or direct backtest integration.


## Official-source re-entry update — 1 December 2026

The primary-source route is clearer than adopting an unverified community interval file:

1. **Dated baseline snapshot:** individual official Nifty Indices index pages expose an "Index Constituent" download. For example, the Nifty 50 page links the current constituent CSV at `/IndexConstituent/ind_nifty50list.csv`. This is a dated/current snapshot, not a historical timeline.
2. **Historical event stream:** the official Nifty Indices press-release archive lists dated additions, removals, replacements and corporate-action adjustments, with stated effective dates. The archive includes a 20 November 2026 replacement notice effective 30 November 2026, plus ad-hoc exclusions and corporate-action notices during 2026. A complete event ledger still has to be collected and checked; the press-release page itself is not a normalized event table.
3. **Schedule and exceptions:** the official reconstitution calendar lists semi-annual broad-index reviews on the last working day of March and September. It also explicitly allows additional reviews for suspension, delisting and schemes of arrangement. Therefore a schedule-only generator would miss material changes.
4. **Methodology:** the official equity-index methodology defines eligibility/reconstitution rules and corporate-action treatment. Historical methodology versions must be retained; today's methodology must not be retroactively applied to all past periods.
5. **Licensing:** NSE Indices states that it retains proprietary rights in index names, trademarks, copyrights, compilation, composition and changes, and offers historical data products. Before commercial/public redistribution of reconstructed constituent data, obtain and document the appropriate rights rather than assuming that a public press-release URL grants a redistribution license.

Official entry points reviewed:
- Nifty 50 official index page/current constituent download: https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50
- Official dated press-release archive: https://www.niftyindices.com/press-release
- Official index reconstitution calendar: https://www.niftyindices.com/resources/index-rebalancing-schedule
- Official equity-index methodology: https://www.niftyindices.com/Methodology/Method_NIFTY_Equity_Indices.pdf
- NSE Indices data subscription / rights notice: https://www.nse.in/static/nse-indices/index-data-subscription

### Independent open-data candidate cross-check

A second public reconstruction candidate, `BKKB20/nse-index-history`, claims 28 indices over 2004–2026 using roughly 100 NSE circulars and current-member CSVs. Its own README lists three scanned 2018–2019 circulars as unprocessed and says pre-2010 name-to-ticker mapping is incomplete. Its visible repository history is concentrated on 31 March 2026. It is useful as an independent comparison sample, not a production source.

The previously audited `aditya-jha/nse-historical-membership` candidate remains rejected for ranking use. Its own validation report and shipped intervals show broad cardinality/subset drift; its coverage report also flags that Nifty 500 currently has 499 rows against a 500-member target. Neither community dataset is promoted into the application.

## Event-reconstruction foundation added

The feature branch now contains `src/lib/point-in-time-membership.ts`. Given a dated baseline constituent snapshot and dated ADD/REMOVE events, it reconstructs historical membership by reversing later effective-date events. The output uses half-open `[validFrom, validTo)` intervals and checks:

- index identity and ISO dates;
- baseline/change symbol validity and duplicate/conflicting changes;
- HTTPS source URLs on NSE / Nifty Indices official domains and SHA-256 field format;
- impossible reverse operations (for example, reversing an ADD when the symbol is absent in the later snapshot);
- fixed-size index cardinality at every reconstructed interval;
- requested dates outside declared source coverage or later than the baseline.

**This is an engine foundation, not a source dataset.** The current code validates that a SHA-256 value is present and well-formed; the future workbench must hash the actual imported PDF/CSV bytes and bind each event to the corresponding archived document. It cannot prove that every relevant press release was collected or that index membership is licensed for redistribution. Its `rankingEligible` output is deliberately hard-coded false until source completeness, security-price coverage, delisted names, symbol continuity and corporate-action handling are independently accepted.

Nine focused regression tests cover reverse reconstruction, event contradictions, duplicate/conflicting changes, provenance gates, coverage gaps, baseline-period limits, cardinality and future-effective announcements.


## Point-in-time event-ledger workbench and local evidence archive — 1 December 2026

The Data workbench now provides a baseline + event-ledger workflow. A baseline CSV must contain a `SYMBOL` column; a `SERIES` column is filtered to EQ. A manually transcribed event ledger requires `INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE`. Every row is linked by filename to an uploaded original PDF/HTML circular; the browser hashes the baseline CSV, event ledger and all circular bytes with SHA-256 before passing events into the reconstruction engine. Events without an uploaded source document block the build.

Reconstruction outputs inspectable point-in-time snapshots and contiguous half-open validity intervals. The workbench surfaces cardinality and contradiction issues and exports the run as JSON. It never flips ranking eligibility: `rankingEligible` remains hard-coded false.

A separate IndexedDB archive stores the complete source package (baseline, event ledger, circulars), configuration, checksums and reconstruction. It supports deterministic archive fingerprints, idempotent exact-batch saves, browser-quota checks, restore after verifying all checksums, reprocessing with the current parser, per-source download, manifest export and delete. The archive is local to the current browser profile and can be removed by site-data clearing or browser eviction; export independent backups.

The evidence workflow is not an authoritative automatic collector. It does not OCR circular PDFs, discover every relevant press release, verify event-ledger completeness, authenticate the publisher, establish redistribution rights or load adjusted prices for removed/delisted securities. The user manually declares the source-coverage start. No historical stock ranking/backtest eligibility is granted by this reconstruction. Corporate-action and symbol-continuity processing remain open.

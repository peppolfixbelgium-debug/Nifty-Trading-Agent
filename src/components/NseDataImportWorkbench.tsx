import { useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  ingestNseBhavcopyBatch,
  nseBhavcopyDateFromFilename,
  type NseBhavcopyBatchResult
} from "../lib/nse-bhavcopy-ingestion.js";

const MAX_BATCH_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

function downloadJson(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

function formatBytes(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
}

export default function NseDataImportWorkbench() {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [result, setResult] = useState<NseBhavcopyBatchResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalBytes = useMemo(() => files.reduce((total, file) => total + file.size, 0), [files]);
  const symbols = result?.histories.length ?? 0;
  const sessionFiles = result?.archiveAudit.receivedUniqueSessionCount ?? 0;
  const issues = result?.archiveAudit.issues ?? [];

  function chooseFiles(event: ChangeEvent<HTMLInputElement>) {
    const next = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    setError(null);
    setResult(null);
    setFiles([]);
    if (next.length === 0) return;
    if (next.some((file) => !file.name.toLowerCase().endsWith(".csv"))) {
      setError("Only NSE daily CSV files are accepted in this workbench.");
      return;
    }
    if (next.some((file) => file.size > MAX_FILE_BYTES)) {
      setError("A single CSV exceeds the 20 MB per-file safety limit.");
      return;
    }
    const total = next.reduce((sum, file) => sum + file.size, 0);
    if (total > MAX_BATCH_BYTES) {
      setError("This batch exceeds the 50 MB browser-memory limit. Import a smaller date range.");
      return;
    }
    const dates = next.map((file) => nseBhavcopyDateFromFilename(file.name)).filter((date): date is string => date !== null).sort();
    setFiles(next);
    if (dates.length > 0) {
      setStartDate(dates[0]!);
      setEndDate(dates[dates.length - 1]!);
    }
  }

  async function validateBatch() {
    if (files.length === 0) {
      setError("Choose one or more official NSE sec_bhavdata_full_DDMMYYYY.csv files first.");
      return;
    }
    if (!startDate || !endDate || startDate > endDate) {
      setError("Choose a valid start and end date for the archive audit.");
      return;
    }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const inputs = await Promise.all(files.map(async (file) => ({ name: file.name, content: await file.text() })));
      const audited = ingestNseBhavcopyBatch(inputs, startDate, endDate);
      setResult(audited);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The selected files could not be processed.");
    } finally {
      setBusy(false);
    }
  }

  function clearBatch() {
    setFiles([]);
    setResult(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  const report = result ? {
    reportType: "NSE_BHAVCOPY_BATCH_AUDIT",
    generatedAt: new Date().toISOString(),
    source: "User-supplied NSE cash-market daily Bhavcopy CSV files",
    startDate: result.startDate,
    endDate: result.endDate,
    status: result.status,
    archiveAudit: result.archiveAudit,
    sourceFiles: result.sourceFiles,
    totals: {
      files: result.files.length,
      acceptedRows: result.totalRows,
      equityRows: result.eqRows,
      nonEquityRowsExcluded: result.nonEqRowsExcluded,
      instruments: result.histories.length,
      equityCandles: result.histories.reduce((total, item) => total + item.sessionCount, 0)
    },
    files: result.files.map((file, index) => ({
      name: files[index]?.name ?? "unknown.csv",
      fileDate: file.fileDate,
      status: file.status,
      sourceRowCount: file.sourceRowCount,
      acceptedRowCount: file.acceptedRowCount,
      rejectedRowCount: file.rejectedRowCount,
      duplicateRowCount: file.duplicateRowCount,
      ignoredSeriesRowCount: file.ignoredSeriesRowCount,
      issues: file.issues
    })),
    notes: result.notes
  } : null;

  return <section className="nse-workbench" aria-labelledby="nse-workbench-title">
    <div className="nse-workbench-hero">
      <div>
        <div className="section-kicker">HISTORICAL DATA FOUNDATION / NSE CASH MARKET</div>
        <h2 id="nse-workbench-title">NSE data import workbench</h2>
        <p>Import official daily Bhavcopy CSVs, validate each file and audit expected exchange sessions before any dataset is considered for research.</p>
      </div>
      <span className="nse-workbench-mode"><i></i> LOCAL BROWSER PROCESSING</span>
    </div>

    <div className="nse-workbench-boundary">
      <strong>Data-integrity boundary</strong>
      <span>Files are processed in this browser session only. Nothing is uploaded or saved to a server. A green file parse does not certify full market-universe coverage.</span>
    </div>

    <div className="nse-import-grid">
      <section className="nse-import-card">
        <div className="nse-card-heading"><span className="nse-step">01</span><div><h3>Select NSE daily files</h3><p>Choose multiple files for a continuous historical period.</p></div></div>
        <label className="nse-dropzone">
          <input ref={inputRef} type="file" accept=".csv,text/csv" multiple onChange={chooseFiles} />
          <span className="nse-upload-icon">↑</span>
          <strong>{files.length ? "Replace selected files" : "Choose Bhavcopy CSV files"}</strong>
          <small>Expected filename: sec_bhavdata_full_DDMMYYYY.csv</small>
          <span className="nse-upload-action">Browse files</span>
        </label>
        <div className="nse-file-summary"><span>{files.length} file(s) selected</span><strong>{formatBytes(totalBytes)}</strong></div>
        {files.length > 0 && <div className="nse-file-list">
          {files.slice(0, 8).map((file) => <div key={file.name}><span title={file.name}>{file.name}</span><small>{formatBytes(file.size)}</small></div>)}
          {files.length > 8 && <small className="nse-more-files">+ {files.length - 8} more files</small>}
        </div>}
        <p className="nse-limit-note">Limits: 20 MB per file · 50 MB per batch. Duplicate filenames are not silently discarded; the archive audit reports duplicate session dates.</p>
      </section>

      <section className="nse-import-card">
        <div className="nse-card-heading"><span className="nse-step">02</span><div><h3>Define audit period</h3><p>Dates are prefilled from recognized NSE archive filenames.</p></div></div>
        <div className="nse-date-fields">
          <label><span>Start date</span><input type="date" value={startDate} onChange={(event) => { setStartDate(event.target.value); setResult(null); }} /></label>
          <label><span>End date</span><input type="date" value={endDate} onChange={(event) => { setEndDate(event.target.value); setResult(null); }} /></label>
        </div>
        <div className="nse-period-note"><strong>Session-aware audit</strong><span>Weekends and known NSE holidays are excluded using the repository's bundled exchange calendar. Unsupported calendar periods fail closed.</span></div>
        <button type="button" className="scan-button nse-validate-button" onClick={() => void validateBatch()} disabled={busy || files.length === 0 || !startDate || !endDate}>
          {busy ? <><span className="spinner"></span> Validating files…</> : <>Validate batch <span>↗</span></>}
        </button>
        <button type="button" className="command-secondary-button nse-clear-button" onClick={clearBatch} disabled={busy || (files.length === 0 && !result)}>Clear batch</button>
      </section>
    </div>

    {error && <div className="error-banner" role="alert"><strong>Import not completed</strong><span>{error}</span></div>}

    {result && <>
      <div className="nse-results-heading">
        <div><div className="section-kicker">03 / VALIDATION RESULT</div><h3>Archive audit</h3><p>{result.startDate} → {result.endDate} · {result.archiveAudit.calendarVersion} calendar</p></div>
        <div className="nse-result-actions"><span className={"nse-audit-status nse-audit-" + result.status.toLowerCase()}>{result.status === "PASS" ? "SESSION + UNIVERSE PASS" : result.status === "LIMITED" ? "LIMITED · UNIVERSE NOT CERTIFIED" : "FAIL · DO NOT USE"}</span>
          <button type="button" className="export-button" onClick={() => downloadJson(report, "nse-bhavcopy-audit-" + result.startDate + "-" + result.endDate + ".json")}>↓ Export audit JSON</button>
        </div>
      </div>

      <div className="nse-metric-grid">
        <article><small>EXPECTED SESSIONS</small><strong>{result.archiveAudit.expectedSessionCount.toLocaleString("en-IN")}</strong><span>{sessionFiles} unique session files received</span></article>
        <article><small>PARSED CSV FILES</small><strong>{result.files.length.toLocaleString("en-IN")}</strong><span>{result.files.filter((file) => file.status === "PASS").length} pass · {result.files.filter((file) => file.status === "LIMITED").length} limited · {result.files.filter((file) => file.status === "FAIL").length} fail</span></article>
        <article><small>EQ INSTRUMENTS</small><strong>{symbols.toLocaleString("en-IN")}</strong><span>{result.eqRows.toLocaleString("en-IN")} EQ rows converted to daily candles</span></article>
        <article><small>REJECTED ROWS</small><strong>{result.archiveAudit.rejectedRowCount.toLocaleString("en-IN")}</strong><span>{result.nonEqRowsExcluded.toLocaleString("en-IN")} non-EQ rows excluded</span></article>
      </div>

      <div className="nse-audit-gates">
        <div><span>SESSION FILE COVERAGE</span><strong className={"nse-gate-" + result.archiveAudit.sessionFileStatus.toLowerCase()}>{result.archiveAudit.sessionFileStatus}</strong></div>
        <div><span>EXPECTED SYMBOL COVERAGE</span><strong className="nse-gate-limited">{result.archiveAudit.universeCoverageStatus}</strong></div>
        <p>Full universe coverage requires an authoritative expected-symbol list for every session. This upload does not provide that independent reference, so overall status cannot become PASS.</p>
      </div>

      <div className="nse-audit-columns">
        <section className="nse-audit-panel"><h4>Session gaps &amp; issues <span>{issues.length}</span></h4>
          {issues.length === 0 ? <p className="nse-clean-state">No session or archive issues detected.</p> : <ul>{issues.slice(0, 40).map((issue, index) => <li key={issue.code + String(issue.date) + index}><b>{issue.code}</b><span>{issue.message}</span></li>)}</ul>}
          {issues.length > 40 && <p className="nse-more-files">Showing first 40 of {issues.length} issues. Full list is included in the exported audit.</p>}
        </section>
        <section className="nse-audit-panel"><h4>File-level validation <span>{result.sourceFiles.length}</span></h4>
          <div className="nse-source-files">{result.sourceFiles.slice(0, 60).map((file, index) => <details className="nse-source-file" key={file.name + index}><summary><span title={file.name}>{file.name}</span><small>{file.fileDate ?? "DATE UNKNOWN"}</small><b className={"nse-file-status nse-file-" + file.status.toLowerCase()}>{file.status}</b></summary>{result.files[index]?.issues.length ? <ul>{result.files[index]!.issues.slice(0, 12).map((issue, issueIndex) => <li key={issue.code + issueIndex}><b>{issue.code}</b><span>{issue.message}</span></li>)}</ul> : <p className="nse-clean-state">No row-level issues reported.</p>}</details>)}</div>
          {result.sourceFiles.length > 60 && <p className="nse-more-files">Showing first 60 files.</p>}
        </section>
      </div>
      <div className="nse-workbench-footnote">The parsed EQ candles are currently held in memory for inspection only. They are not yet persisted, adjusted for corporate actions, or connected to the backtest engine.</div>
    </>}
  </section>;
}

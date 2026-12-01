import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import PitMembershipWorkbench from "./PitMembershipWorkbench";
import {
  ingestNseBhavcopyBatch,
  nseBhavcopyDateFromFilename,
  type NseBhavcopyBatchResult
} from "../lib/nse-bhavcopy-ingestion.js";
import {
  deleteNseArchiveBatch,
  getNseArchiveStorageInfo,
  listNseArchiveBatches,
  loadNseArchiveBatch,
  saveNseArchiveBatch,
  verifyNseArchiveFile,
  type NseArchiveStorageInfo,
  type NseArchiveSummary
} from "../lib/nse-bhavcopy-archive-store.js";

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
  const [archives, setArchives] = useState<NseArchiveSummary[]>([]);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState<string | null>(null);
  const [archiveStorage, setArchiveStorage] = useState<NseArchiveStorageInfo | null>(null);

  useEffect(() => { void refreshArchiveLibrary(); }, []);

  const totalBytes = useMemo(() => files.reduce((total, file) => total + file.size, 0), [files]);
  const symbols = result?.histories.length ?? 0;
  const sessionFiles = result?.archiveAudit.receivedUniqueSessionCount ?? 0;
  const issues = result?.archiveAudit.issues ?? [];

  async function refreshArchiveLibrary() {
    try {
      const [saved, storage] = await Promise.all([listNseArchiveBatches(), getNseArchiveStorageInfo()]);
      setArchives(saved);
      setArchiveStorage(storage);
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "The local archive is unavailable in this browser.");
    }
  }

  async function saveCurrentBatch() {
    if (!result || files.length === 0) return;
    setArchiveBusy(true);
    setArchiveMessage(null);
    try {
      const storedFiles = files.map((file, index) => {
        const parsed = result.files[index];
        return {
          name: file.name,
          blob: file.slice(0, file.size, "text/csv"),
          lastModified: file.lastModified,
          fileDate: parsed?.fileDate ?? null,
          status: parsed?.status ?? "FAIL" as const,
          acceptedRows: parsed?.acceptedRowCount ?? 0,
          rejectedRows: parsed?.rejectedRowCount ?? 0,
          duplicateRows: parsed?.duplicateRowCount ?? 0
        };
      });
      const receipt = await saveNseArchiveBatch({
        startDate: result.startDate,
        endDate: result.endDate,
        status: result.status,
        audit: result.archiveAudit,
        notes: result.notes,
        acceptedRows: result.totalRows,
        rejectedRows: result.archiveAudit.rejectedRowCount,
        eqRows: result.eqRows,
        nonEqRowsExcluded: result.nonEqRowsExcluded,
        instrumentCount: result.histories.length,
        candleCount: result.histories.reduce((total, history) => total + history.sessionCount, 0),
        files: storedFiles
      });
      await refreshArchiveLibrary();
      const persistence = receipt.storage.persisted === true
        ? " Browser persistence is enabled."
        : receipt.storage.persisted === false
          ? " Browser persistence was not granted; export a copy for long-term safety."
          : " Browser persistence status is unavailable; export a copy for long-term safety.";
      setArchiveMessage(
        receipt.duplicate
          ? "This exact file batch already exists in the local archive · " + receipt.archiveId.slice(0, 12) + "."
          : "Saved " + receipt.fileCount + " source files · " + formatBytes(receipt.totalBytes) + " · archive " + receipt.archiveId.slice(0, 12) + "." + persistence
      );
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not save this batch to the local archive.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function restoreArchiveBatch(archiveId: string) {
    setArchiveBusy(true);
    setArchiveMessage(null);
    setError(null);
    try {
      const saved = await loadNseArchiveBatch(archiveId);
      if (!saved) throw new Error("The selected archive batch no longer exists in this browser.");
      if (saved.format !== "nifty-trading-agent/nse-bhavcopy-archive" || saved.formatVersion !== 1) {
        throw new Error("This archive format is not supported by the current importer.");
      }
      const verified = await Promise.all(saved.files.map(async (file) => ({
        file,
        valid: await verifyNseArchiveFile(file)
      })));
      const invalid = verified.filter((entry) => !entry.valid);
      if (invalid.length > 0) throw new Error(invalid.length + " archived source file(s) failed SHA-256 verification. The batch was not restored.");
      const inputs = await Promise.all(saved.files.map(async (file) => ({ name: file.name, content: await file.blob.text() })));
      const restored = ingestNseBhavcopyBatch(inputs, saved.startDate, saved.endDate);
      setFiles(saved.files.map((file) => new File([file.blob], file.name, { type: "text/csv", lastModified: file.lastModified })));
      setStartDate(saved.startDate);
      setEndDate(saved.endDate);
      setResult(restored);
      setArchiveMessage(
        "Archive restored and all " + saved.fileCount + " source files passed SHA-256 verification. " +
        "The candles and audit were rebuilt using the current importer version; result: " + restored.status + "."
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not restore the selected archive batch.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function exportArchiveManifest(archiveId: string) {
    try {
      const saved = await loadNseArchiveBatch(archiveId);
      if (!saved) throw new Error("The selected archive batch no longer exists.");
      const manifest = {
        format: saved.format,
        formatVersion: saved.formatVersion,
        archiveId: saved.archiveId,
        ingestorVersion: saved.ingestorVersion,
        createdAt: saved.createdAt,
        startDate: saved.startDate,
        endDate: saved.endDate,
        status: saved.status,
        calendarVersion: saved.calendarVersion,
        expectedSessionCount: saved.expectedSessionCount,
        receivedSessionCount: saved.receivedSessionCount,
        sessionFileStatus: saved.sessionFileStatus,
        universeCoverageStatus: saved.universeCoverageStatus,
        totals: {
          fileCount: saved.fileCount,
          totalBytes: saved.totalBytes,
          acceptedRows: saved.acceptedRows,
          rejectedRows: saved.rejectedRows,
          eqRows: saved.eqRows,
          nonEqRowsExcluded: saved.nonEqRowsExcluded,
          instrumentCount: saved.instrumentCount,
          candleCount: saved.candleCount
        },
        audit: saved.audit,
        notes: saved.notes,
        sourceFiles: saved.files.map((file) => ({
          name: file.name,
          lastModified: file.lastModified,
          size: file.blob.size,
          fileDate: file.fileDate,
          status: file.status,
          acceptedRows: file.acceptedRows,
          rejectedRows: file.rejectedRows,
          duplicateRows: file.duplicateRows,
          checksumSha256: file.checksumSha256
        })),
        restoreInstructions: "Keep this manifest with the original CSV files. To restore on another browser/device, select all listed CSV files in the Data workbench and validate the same date range. The archive ID is a content fingerprint, not a cloud location."
      };
      downloadJson(manifest, "nse-archive-manifest-" + saved.archiveId.slice(0, 16) + ".json");
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not export the archive manifest.");
    }
  }

  async function exportArchiveSourceFile(archiveId: string, fileIndex: number) {
    try {
      const saved = await loadNseArchiveBatch(archiveId);
      const file = saved?.files[fileIndex];
      if (!file) throw new Error("The requested source file is not available in this archive.");
      if (!await verifyNseArchiveFile(file)) throw new Error("SHA-256 verification failed. The source file was not exported.");
      const href = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = file.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not export the source file.");
    }
  }

  async function removeArchiveBatch(archiveId: string) {
    if (!window.confirm("Delete this local NSE archive batch and its stored source CSV files? This cannot be undone.")) return;
    setArchiveBusy(true);
    setArchiveMessage(null);
    try {
      await deleteNseArchiveBatch(archiveId);
      await refreshArchiveLibrary();
      setArchiveMessage("Archive batch deleted from this browser.");
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not delete the archive batch.");
    } finally {
      setArchiveBusy(false);
    }
  }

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
      <span>Files stay in this browser. You choose when to save original CSVs and their audit into local IndexedDB; nothing is uploaded to a server. A green file parse does not certify full market-universe coverage.</span>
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
      <div className="nse-workbench-footnote">The archive stores original CSV source files, SHA-256 checksums and audit metadata locally. Restoring a batch verifies every source file and rebuilds candles with the current parser. Corporate-action adjustments and backtest integration are not implemented.</div>
    </>}

    <section className="nse-archive-library" aria-labelledby="nse-archive-library-title">
      <div className="nse-archive-library-heading">
        <div><div className="section-kicker">04 / PERSISTENT LOCAL STORAGE</div><h3 id="nse-archive-library-title">Historical archive library</h3><p>Versioned source batches stored in this browser's IndexedDB. No cloud account or paid storage service.</p></div>
        <div className="nse-storage-badge"><span>STORAGE PERSISTENCE</span><strong>{archiveStorage?.persisted === true ? "GRANTED" : archiveStorage?.persisted === false ? "NOT GRANTED" : "UNKNOWN"}</strong></div>
      </div>
      <div className="nse-storage-meter">
        <div><span>Browser storage used</span><strong>{archiveStorage?.usageBytes !== null && archiveStorage?.usageBytes !== undefined ? formatBytes(archiveStorage.usageBytes) : "Unavailable"}{archiveStorage?.quotaBytes ? " / " + formatBytes(archiveStorage.quotaBytes) : ""}</strong></div>
        <div><span>Safe headroom check</span><strong>{archiveStorage?.availableBytes !== null && archiveStorage?.availableBytes !== undefined ? formatBytes(archiveStorage.availableBytes) + " available" : "Quota estimate unavailable"}</strong></div>
      </div>
      {archiveMessage && <div className="nse-archive-message" role="status">{archiveMessage}</div>}
      {result && <div className="nse-save-current">
        <div><strong>Save the validated batch</strong><small>Original CSV files + SHA-256 per-file checksums + audit + calendar/version metadata. Source data is retained for future reprocessing.</small></div>
        <button type="button" className="scan-button" onClick={() => void saveCurrentBatch()} disabled={archiveBusy || files.length === 0}>{archiveBusy ? "Working…" : "Save to local archive"}</button>
      </div>}
      {archives.length === 0 ? <div className="nse-archive-empty"><strong>No archived batches yet</strong><span>Validate a CSV batch, then save it here. Export the manifest and original CSVs as an independent backup.</span></div> :
        <div className="nse-archive-list">{archives.map((archive) => <article className="nse-archive-item" key={archive.archiveId}>
          <div className="nse-archive-item-main">
            <div className="nse-archive-title-line"><strong>{archive.startDate} → {archive.endDate}</strong><span className={"nse-audit-status nse-audit-" + archive.status.toLowerCase()}>{archive.status}</span></div>
            <small>{archive.archiveId.slice(0, 20)}… · saved {new Date(archive.createdAt).toLocaleString()}</small>
            <span>{archive.fileCount} files · {formatBytes(archive.totalBytes)} · {archive.instrumentCount} EQ instruments · {archive.candleCount.toLocaleString("en-IN")} candles</span>
            <span>Sessions: {archive.receivedSessionCount}/{archive.expectedSessionCount} · symbol coverage: {archive.universeCoverageStatus}</span>
          </div>
          <div className="nse-archive-actions">
            <button type="button" className="export-button" disabled={archiveBusy} onClick={() => void restoreArchiveBatch(archive.archiveId)}>↻ Verify &amp; restore</button>
            <button type="button" className="export-button" disabled={archiveBusy} onClick={() => void exportArchiveManifest(archive.archiveId)}>↓ Manifest</button>
            <details className="nse-archive-files-menu"><summary>Source CSVs ({archive.fileCount})</summary><div>{archive.sourceFileNames.map((fileName, index) => <button key={archive.archiveId + index} type="button" disabled={archiveBusy} onClick={() => void exportArchiveSourceFile(archive.archiveId, index)}>{fileName}</button>)}</div></details>
            <button type="button" className="export-button nse-archive-delete" disabled={archiveBusy} onClick={() => void removeArchiveBatch(archive.archiveId)}>Delete</button>
          </div>
        </article>)}</div>}
      <p className="nse-archive-caveat">Browser-local storage can still be removed by clearing site data or changing browser/device. The browser may evict non-persisted storage. Keep the manifest and original CSV files in an independent backup location. Archive checksums detect content changes; they do not prove that the original exchange file was authentic.</p>
    </section>

    <PitMembershipWorkbench />
  </section>;
}

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import type { PitCsvIssue } from "../lib/point-in-time-membership-csv.js";
import type { PitMembershipBuildResult } from "../lib/point-in-time-membership.js";
import {
  buildPitMembershipRun,
  type PitMembershipRunConfig
} from "../lib/point-in-time-membership-runner.js";
import {
  deletePitMembershipArchive,
  getPitMembershipArchiveStorageInfo,
  listPitMembershipArchives,
  loadPitMembershipArchive,
  savePitMembershipArchive,
  verifyPitMembershipArchive,
  type PitArchiveStorageInfo,
  type PitMembershipArchiveSummary
} from "../lib/pit-membership-archive-store.js";

const MAX_SOURCE_FILE_BYTES = 20 * 1024 * 1024;
const MAX_SOURCE_BATCH_BYTES = 50 * 1024 * 1024;

function downloadJson(value: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

function bytesLabel(bytes: number) {
  return bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + " MB" : Math.max(1, Math.round(bytes / 1024)) + " KB";
}

function issueClass(issue: PitCsvIssue) {
  return issue.severity === "ERROR" ? "pit-issue-error" : "pit-issue-warning";
}

function downloadLedgerTemplate() {
  const template = [
    "INDEX_ID,EFFECTIVE_DATE,ACTION,SYMBOL,SOURCE_FILE_NAME,SOURCE_TITLE,SOURCE_URL,PUBLISHED_DATE",
    "NIFTY_50,2024-01-05,ADD,EXAMPLE,official-circular.pdf,Official index replacement notice,https://www.niftyindices.com/Press_Release/replace-with-real-url.pdf,2024-01-02"
  ].join("\r\n");
  const href = URL.createObjectURL(new Blob([template], { type: "text/csv;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "nifty-index-membership-event-ledger-template.csv";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

export default function PitMembershipWorkbench() {
  const baselineInput = useRef<HTMLInputElement | null>(null);
  const ledgerInput = useRef<HTMLInputElement | null>(null);
  const sourceInput = useRef<HTMLInputElement | null>(null);
  const [indexId, setIndexId] = useState("NIFTY_50");
  const [targetSize, setTargetSize] = useState("50");
  const [requestedStartDate, setRequestedStartDate] = useState("");
  const [requestedEndDate, setRequestedEndDate] = useState("");
  const [sourceCoverageFrom, setSourceCoverageFrom] = useState("");
  const [baselineDate, setBaselineDate] = useState("");
  const [baselinePublishedDate, setBaselinePublishedDate] = useState("");
  const [baselineTitle, setBaselineTitle] = useState("Official Nifty 50 constituent snapshot");
  const [baselineUrl, setBaselineUrl] = useState("https://www.niftyindices.com/IndexConstituent/ind_nifty50list.csv");
  const [baselineFile, setBaselineFile] = useState<File | null>(null);
  const [ledgerFile, setLedgerFile] = useState<File | null>(null);
  const [sourceFiles, setSourceFiles] = useState<File[]>([]);
  const [result, setResult] = useState<PitMembershipBuildResult | null>(null);
  const [csvIssues, setCsvIssues] = useState<PitCsvIssue[]>([]);
  const [baselineSymbols, setBaselineSymbols] = useState<string[]>([]);
  const [acceptedEvents, setAcceptedEvents] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inspectDate, setInspectDate] = useState("");
  const [archives, setArchives] = useState<PitMembershipArchiveSummary[]>([]);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveMessage, setArchiveMessage] = useState<string | null>(null);
  const [archiveStorage, setArchiveStorage] = useState<PitArchiveStorageInfo | null>(null);

  useEffect(() => { void refreshArchives(); }, []);

  const totalSourceBytes = useMemo(
    () => [baselineFile, ledgerFile, ...sourceFiles].reduce((total, file) => total + (file?.size ?? 0), 0),
    [baselineFile, ledgerFile, sourceFiles]
  );

  function clearResult() {
    setResult(null);
    setCsvIssues([]);
    setError(null);
  }

  function chooseOneFile(
    event: ChangeEvent<HTMLInputElement>,
    setter: (file: File | null) => void,
    allowed: RegExp,
    label: string
  ) {
    const file = event.currentTarget.files?.[0] ?? null;
    event.currentTarget.value = "";
    clearResult();
    if (!file) return;
    if (!allowed.test(file.name)) {
      setError(label + " must use one of the supported file types.");
      setter(null);
      return;
    }
    if (file.size > MAX_SOURCE_FILE_BYTES) {
      setError(label + " exceeds the 20 MB per-file limit.");
      setter(null);
      return;
    }
    setter(file);
  }

  function chooseSourceFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    clearResult();
    if (selected.some((file) => !/\.(pdf|html?|htm)$/i.test(file.name))) {
      setSourceFiles([]);
      setError("Only official circular PDFs or saved HTML source documents are accepted for change evidence.");
      return;
    }
    if (selected.some((file) => file.size > MAX_SOURCE_FILE_BYTES)) {
      setSourceFiles([]);
      setError("A source document exceeds the 20 MB per-file limit.");
      return;
    }
    if (new Set(selected.map((file) => file.name.toLowerCase())).size !== selected.length) {
      setSourceFiles([]);
      setError("Source document filenames must be unique. Rename duplicate files before import.");
      return;
    }
    const previousBytes = (baselineFile?.size ?? 0) + (ledgerFile?.size ?? 0);
    if (selected.reduce((sum, file) => sum + file.size, previousBytes) > MAX_SOURCE_BATCH_BYTES) {
      setSourceFiles([]);
      setError("All baseline, ledger and evidence files together must stay under 50 MB.");
      return;
    }
    setSourceFiles(selected);
  }

  function currentConfig(): PitMembershipRunConfig {
    return {
      indexId: indexId.trim().toUpperCase(),
      targetSize: targetSize.trim() ? Number(targetSize) : null,
      requestedStartDate,
      requestedEndDate,
      sourceCoverageFrom,
      baselineDate,
      baselineTitle: baselineTitle.trim(),
      baselineUrl: baselineUrl.trim(),
      baselinePublishedDate: baselinePublishedDate.trim() || null
    };
  }

  async function refreshArchives() {
    try {
      const [saved, storage] = await Promise.all([
        listPitMembershipArchives(),
        getPitMembershipArchiveStorageInfo()
      ]);
      setArchives(saved);
      setArchiveStorage(storage);
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "The local PIT archive is unavailable in this browser.");
    }
  }

  async function saveCurrentArchive() {
    if (!result || !baselineFile || !ledgerFile || sourceFiles.length === 0) return;
    setArchiveBusy(true);
    setArchiveMessage(null);
    try {
      const files = [
        { role: "baseline" as const, name: baselineFile.name, blob: baselineFile, lastModified: baselineFile.lastModified, mimeType: baselineFile.type || "text/csv" },
        { role: "event-ledger" as const, name: ledgerFile.name, blob: ledgerFile, lastModified: ledgerFile.lastModified, mimeType: ledgerFile.type || "text/csv" },
        ...sourceFiles.map((file) => ({ role: "circular" as const, name: file.name, blob: file, lastModified: file.lastModified, mimeType: file.type || "application/pdf" }))
      ];
      const receipt = await savePitMembershipArchive({
        config: currentConfig(),
        result,
        baselineConstituentCount: baselineSymbols.length,
        acceptedEventRows: acceptedEvents,
        files
      });
      await refreshArchives();
      const persistence = receipt.storage.persisted === true
        ? " Persistent browser storage is enabled."
        : receipt.storage.persisted === false
          ? " Browser persistence was not granted; keep independent backups."
          : " Browser persistence status is unknown; keep independent backups.";
      setArchiveMessage(
        receipt.duplicate
          ? "This exact evidence package is already archived · " + receipt.archiveId.slice(0, 14) + "."
          : "Saved " + receipt.fileCount + " original evidence files · " + bytesLabel(receipt.totalBytes) + " · run " + receipt.archiveId.slice(0, 14) + "." + persistence
      );
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not save this PIT evidence package.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function restoreArchive(archiveId: string) {
    setArchiveBusy(true);
    setArchiveMessage(null);
    setError(null);
    try {
      const saved = await loadPitMembershipArchive(archiveId);
      if (!saved) throw new Error("The selected PIT archive no longer exists in this browser.");
      if (saved.format !== "nifty-trading-agent/pit-membership-evidence" || saved.formatVersion !== 1) {
        throw new Error("This PIT archive format is not supported by this application version.");
      }
      const verification = await verifyPitMembershipArchive(saved);
      if (!verification.valid) {
        throw new Error("SHA-256 verification failed for: " + verification.failedFiles.join(", ") + ". No source data was restored.");
      }
      const baselineRecord = saved.files.find((file) => file.role === "baseline");
      const ledgerRecord = saved.files.find((file) => file.role === "event-ledger");
      const circularRecords = saved.files.filter((file) => file.role === "circular");
      if (!baselineRecord || !ledgerRecord || circularRecords.length === 0) {
        throw new Error("The archived evidence package is incomplete.");
      }
      const toFile = (file: typeof baselineRecord) => new File([file.blob], file.name, {
        type: file.mimeType,
        lastModified: file.lastModified
      });
      const restoredBaseline = toFile(baselineRecord);
      const restoredLedger = toFile(ledgerRecord);
      const restoredSources = circularRecords.map((file) => toFile(file));
      const rebuilt = await buildPitMembershipRun({
        config: saved.config,
        baselineFile: { name: restoredBaseline.name, blob: restoredBaseline, lastModified: restoredBaseline.lastModified, mimeType: restoredBaseline.type },
        ledgerFile: { name: restoredLedger.name, blob: restoredLedger, lastModified: restoredLedger.lastModified, mimeType: restoredLedger.type },
        sourceDocuments: restoredSources.map((file) => ({ name: file.name, blob: file, lastModified: file.lastModified, mimeType: file.type }))
      });
      if (!rebuilt.result) throw new Error("Source files passed checksum verification, but the current parser could not rebuild the archived run. Inspect CSV issues before proceeding.");
      setIndexId(saved.config.indexId);
      setTargetSize(saved.config.targetSize === null ? "" : String(saved.config.targetSize));
      setRequestedStartDate(saved.config.requestedStartDate);
      setRequestedEndDate(saved.config.requestedEndDate);
      setSourceCoverageFrom(saved.config.sourceCoverageFrom);
      setBaselineDate(saved.config.baselineDate);
      setBaselineTitle(saved.config.baselineTitle);
      setBaselineUrl(saved.config.baselineUrl);
      setBaselinePublishedDate(saved.config.baselinePublishedDate ?? "");
      setBaselineFile(restoredBaseline);
      setLedgerFile(restoredLedger);
      setSourceFiles(restoredSources);
      setCsvIssues(rebuilt.csvIssues);
      setBaselineSymbols(rebuilt.baselineSymbols);
      setAcceptedEvents(rebuilt.acceptedEventRows);
      setResult(rebuilt.result);
      setInspectDate(rebuilt.result.snapshots[0]?.asOfDate ?? "");
      setArchiveMessage(
        "Archive restored · all " + verification.verifiedFiles + " source files passed SHA-256 verification · rebuilt with current parser and engine · status " + rebuilt.result.status + "."
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not restore the PIT archive.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function exportArchiveManifest(archiveId: string) {
    try {
      const saved = await loadPitMembershipArchive(archiveId);
      if (!saved) throw new Error("The selected PIT archive no longer exists.");
      const verification = await verifyPitMembershipArchive(saved);
      const manifest = {
        format: saved.format,
        formatVersion: saved.formatVersion,
        archiveId: saved.archiveId,
        createdAt: saved.createdAt,
        engineVersion: saved.engineVersion,
        config: saved.config,
        result: saved.result,
        totals: {
          baselineConstituentCount: saved.baselineConstituentCount,
          acceptedEventRows: saved.acceptedEventRows,
          circularDocumentCount: saved.circularDocumentCount,
          totalBytes: saved.totalBytes
        },
        sourceFiles: saved.files.map((file) => ({
          role: file.role,
          name: file.name,
          mimeType: file.mimeType,
          lastModified: file.lastModified,
          size: file.blob.size,
          sha256: file.sha256
        })),
        integrity: verification,
        independentBackupRequired: true
      };
      downloadJson(manifest, "pit-membership-archive-" + saved.archiveId.slice(0, 16) + ".json");
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not export the PIT archive manifest.");
    }
  }

  async function exportArchiveFile(archiveId: string, fileIndex: number) {
    try {
      const saved = await loadPitMembershipArchive(archiveId);
      const file = saved?.files[fileIndex];
      if (!file) throw new Error("The requested source document is not available in this archive.");
      const verification = await verifyPitMembershipArchive({ ...saved!, files: [file] });
      if (!verification.valid) throw new Error("Source document checksum verification failed; export was blocked.");
      const href = URL.createObjectURL(file.blob);
      const anchor = document.createElement("a");
      anchor.href = href;
      anchor.download = file.name;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not export the archived source file.");
    }
  }

  async function removeArchive(archiveId: string) {
    if (!window.confirm("Delete this PIT reconstruction and all its locally stored source files? This cannot be undone.")) return;
    setArchiveBusy(true);
    setArchiveMessage(null);
    try {
      await deletePitMembershipArchive(archiveId);
      await refreshArchives();
      setArchiveMessage("PIT evidence archive deleted from this browser.");
    } catch (caught) {
      setArchiveMessage(caught instanceof Error ? caught.message : "Could not delete the PIT evidence archive.");
    } finally {
      setArchiveBusy(false);
    }
  }

  async function runReconstruction() {
    clearResult();
    if (!baselineFile || !ledgerFile) {
      setError("Select the dated official constituent CSV and the transcribed event-ledger CSV.");
      return;
    }
    if (sourceFiles.length === 0) {
      setError("Upload the original official press-release/circular documents referenced in the event ledger.");
      return;
    }
    if (!indexId.trim() || !requestedStartDate || !requestedEndDate || !sourceCoverageFrom || !baselineDate) {
      setError("Complete the index ID, baseline date, requested period and declared source-coverage start date.");
      return;
    }
    if (!baselineTitle.trim() || !baselineUrl.trim()) {
      setError("Enter the baseline source title and official URL.");
      return;
    }
    if (totalSourceBytes > MAX_SOURCE_BATCH_BYTES) {
      setError("Total source batch exceeds the 50 MB safety limit.");
      return;
    }

    setBusy(true);
    try {
      const built = await buildPitMembershipRun({
        config: currentConfig(),
        baselineFile: { name: baselineFile.name, blob: baselineFile, lastModified: baselineFile.lastModified, mimeType: baselineFile.type || "text/csv" },
        ledgerFile: { name: ledgerFile.name, blob: ledgerFile, lastModified: ledgerFile.lastModified, mimeType: ledgerFile.type || "text/csv" },
        sourceDocuments: sourceFiles.map((file) => ({ name: file.name, blob: file, lastModified: file.lastModified, mimeType: file.type || "application/pdf" }))
      });
      setCsvIssues(built.csvIssues);
      setBaselineSymbols(built.baselineSymbols);
      setAcceptedEvents(built.acceptedEventRows);
      if (!built.result) throw new Error("CSV validation found blocking issues. Fix the rows below before reconstructing membership.");
      setResult(built.result);
      setInspectDate(built.result.snapshots[0]?.asOfDate ?? "");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The point-in-time membership build failed.");
    } finally {
      setBusy(false);
    }
  }

  const inspectedSnapshot = result?.snapshots.find((snapshot) => snapshot.asOfDate === inspectDate) ?? result?.snapshots[0] ?? null;
  const allIssues = [...csvIssues, ...(result?.issues ?? []).map((issue) => ({
    lineNumber: null,
    code: issue.code,
    severity: issue.severity,
    message: issue.message
  }))];
  const manifest = result ? {
    reportType: "NSE_POINT_IN_TIME_MEMBERSHIP_RECONSTRUCTION",
    generatedAt: new Date().toISOString(),
    engine: "point-in-time-membership/1",
    result,
    csvValidation: {
      baselineConstituentCount: baselineSymbols.length,
      acceptedEventRows: acceptedEvents,
      sourceDocuments: sourceFiles.map((file) => ({
        name: file.name,
        bytes: file.size
      }))
    },
    sourceHandling: "Original documents were hashed in browser memory. This report stores URLs and SHA-256 values, not the documents themselves. Keep and independently back up every original source file."
  } : null;

  return <section className="pit-workbench" aria-labelledby="pit-workbench-title">
    <div className="pit-workbench-hero">
      <div>
        <div className="section-kicker">HISTORICAL MEMBERSHIP / SURVIVORSHIP-BIAS CONTROL</div>
        <h2 id="pit-workbench-title">Point-in-time index membership</h2>
        <p>Rebuild historical index constituents from a dated official baseline and individually sourced additions/removals. The output remains research-only until the full source ledger and historical price coverage pass independent review.</p>
      </div>
      <span className="pit-workbench-badge">RANKING LOCKED</span>
    </div>

    <div className="pit-source-boundary">
      <strong>Evidence boundary</strong>
      <span>This tool hashes the exact files you upload and checks official NSE/Nifty Indices URL domains. It cannot prove the source archive is exhaustive, independently authenticate the publisher, or grant redistribution rights. A completed reconstruction never unlocks stock ranking by itself.</span>
    </div>

    <div className="pit-workbench-grid">
      <section className="pit-workbench-card">
        <div className="pit-card-title"><span>01</span><div><h3>Index &amp; reconstruction window</h3><p>Dates are explicit; no automatic backfilling before documented coverage.</p></div></div>
        <div className="pit-form-grid">
          <label><span>Index ID</span><input value={indexId} onChange={(event) => { setIndexId(event.target.value.toUpperCase()); clearResult(); }} placeholder="NIFTY_50" /></label>
          <label><span>Target constituents <small>Leave blank if variable-size index</small></span><input type="number" min="1" value={targetSize} onChange={(event) => { setTargetSize(event.target.value); clearResult(); }} /></label>
          <label><span>Requested start date</span><input type="date" value={requestedStartDate} onChange={(event) => { setRequestedStartDate(event.target.value); clearResult(); }} /></label>
          <label><span>Requested end date</span><input type="date" value={requestedEndDate} onChange={(event) => { setRequestedEndDate(event.target.value); clearResult(); }} /></label>
          <label><span>Latest baseline as-of date</span><input type="date" value={baselineDate} onChange={(event) => { setBaselineDate(event.target.value); clearResult(); }} /></label>
          <label><span>Declared complete event coverage from</span><input type="date" value={sourceCoverageFrom} onChange={(event) => { setSourceCoverageFrom(event.target.value); clearResult(); }} /></label>
        </div>
        <p className="pit-field-warning">Declare the coverage start only after checking every official reconstitution and ad-hoc notice from that date through the baseline. This is a human attestation, not automatic verification.</p>
      </section>

      <section className="pit-workbench-card">
        <div className="pit-card-title"><span>02</span><div><h3>Official constituent baseline</h3><p>Upload the source CSV for the baseline date; its bytes are hashed locally.</p></div></div>
        <label className="pit-upload-box">
          <input ref={baselineInput} type="file" accept=".csv,text/csv" onChange={(event) => chooseOneFile(event, setBaselineFile, /\.csv$/i, "Baseline snapshot")} />
          <strong>{baselineFile?.name ?? "Choose official constituent CSV"}</strong>
          <small>{baselineFile ? bytesLabel(baselineFile.size) : "Expected a CSV with a SYMBOL column; SERIES, when present, must be EQ."}</small>
          <span>Browse baseline CSV</span>
        </label>
        <div className="pit-form-grid pit-form-one-column">
          <label><span>Baseline source title</span><input value={baselineTitle} onChange={(event) => { setBaselineTitle(event.target.value); clearResult(); }} /></label>
          <label><span>Official source URL</span><input value={baselineUrl} onChange={(event) => { setBaselineUrl(event.target.value); clearResult(); }} placeholder="https://www.niftyindices.com/..." /></label>
          <label><span>Published date <small>Defaults to baseline date</small></span><input type="date" value={baselinePublishedDate} onChange={(event) => { setBaselinePublishedDate(event.target.value); clearResult(); }} /></label>
        </div>
        <p className="pit-official-links">Official starting points: <a href="https://www.niftyindices.com/indices/equity/broad-based-indices/nifty--50" target="_blank" rel="noreferrer">Nifty 50 constituent page</a> · <a href="https://www.niftyindices.com/press-release" target="_blank" rel="noreferrer">Press-release archive</a></p>
      </section>

      <section className="pit-workbench-card">
        <div className="pit-card-title"><span>03</span><div><h3>Transcribed change ledger</h3><p>One row per ADD/REMOVE event. The original circular must be attached to every event.</p></div></div>
        <label className="pit-upload-box">
          <input ref={ledgerInput} type="file" accept=".csv,text/csv" onChange={(event) => chooseOneFile(event, setLedgerFile, /\.csv$/i, "Event ledger")} />
          <strong>{ledgerFile?.name ?? "Choose event-ledger CSV"}</strong>
          <small>{ledgerFile ? bytesLabel(ledgerFile.size) : "Required: index, effective date, action, symbol, circular filename, title, official URL and published date."}</small>
          <span>Browse event ledger</span>
        </label>
        <button type="button" className="export-button pit-template-button" onClick={downloadLedgerTemplate}>↓ Download event ledger template</button>
        <p className="pit-field-warning">The app does not OCR circulars or invent events. Transcribe each notice accurately, use its effective date (not publication date), and include ad-hoc exclusions and corporate-action changes where they affect index membership.</p>
      </section>

      <section className="pit-workbench-card">
        <div className="pit-card-title"><span>04</span><div><h3>Original source documents</h3><p>Upload every PDF/HTML circular referenced by the event-ledger rows.</p></div></div>
        <label className="pit-upload-box">
          <input ref={sourceInput} type="file" accept=".pdf,.html,.htm,application/pdf,text/html" multiple onChange={chooseSourceFiles} />
          <strong>{sourceFiles.length ? sourceFiles.length + " evidence document(s) selected" : "Choose official circular documents"}</strong>
          <small>{sourceFiles.length ? bytesLabel(sourceFiles.reduce((sum, file) => sum + file.size, 0)) : "PDF or saved HTML; filenames must match SOURCE_FILE_NAME exactly."}</small>
          <span>Browse evidence files</span>
        </label>
        {sourceFiles.length > 0 && <div className="pit-source-list">{sourceFiles.slice(0, 10).map((file) => <div key={file.name}><span>{file.name}</span><small>{bytesLabel(file.size)}</small></div>)}{sourceFiles.length > 10 && <small>+ {sourceFiles.length - 10} more files</small>}</div>}
        <p className="pit-field-warning">The browser computes SHA-256 over original uploaded bytes; each ledger row is linked to a hash by its source filename. Checksums prove byte consistency after upload, not publisher authenticity.</p>
      </section>
    </div>

    <div className="pit-run-bar">
      <div><strong>{sourceFiles.length + (baselineFile ? 1 : 0) + (ledgerFile ? 1 : 0)} source files</strong><small>{bytesLabel(totalSourceBytes)} · 20 MB per file / 50 MB per batch · processing stays in this browser</small></div>
      <button type="button" className="scan-button" onClick={() => void runReconstruction()} disabled={busy}>{busy ? <><span className="spinner"></span> Hashing &amp; reconstructing…</> : <>Validate sources &amp; reconstruct <span>↗</span></>}</button>
    </div>

    {error && <div className="error-banner" role="alert"><strong>Reconstruction blocked</strong><span>{error}</span></div>}

    {allIssues.length > 0 && <section className="pit-issues-panel">
      <h3>Validation issues <span>{allIssues.length}</span></h3>
      <ul>{allIssues.slice(0, 60).map((issue, index) => <li className={issueClass(issue)} key={issue.code + String(issue.lineNumber) + index}><b>{issue.code}{issue.lineNumber ? " · row " + issue.lineNumber : ""}</b><span>{issue.message}</span></li>)}</ul>
      {allIssues.length > 60 && <small>First 60 issues shown.</small>}
    </section>}

    {result && <section className="pit-results">
      <div className="pit-results-heading">
        <div><div className="section-kicker">05 / RECONSTRUCTION RESULT</div><h3>{result.indexId} membership timeline</h3><p>{result.reconstructedPeriod.startDate} → {result.reconstructedPeriod.endDate} · baseline {result.baselineAsOfDate}</p></div>
        <div className="pit-result-actions"><span className={"pit-result-status pit-result-" + result.status.toLowerCase()}>{result.status}</span><button type="button" className="export-button" onClick={() => downloadJson(manifest, "pit-membership-" + result.indexId.toLowerCase() + "-" + result.baselineAsOfDate + ".json")}>↓ Export reconstruction JSON</button></div>
      </div>
      <div className="pit-metrics">
        <article><small>BASELINE EQ MEMBERS</small><strong>{baselineSymbols.length.toLocaleString("en-IN")}</strong><span>From supplied constituent CSV</span></article>
        <article><small>ACCEPTED CHANGE EVENTS</small><strong>{acceptedEvents.toLocaleString("en-IN")}</strong><span>Transcribed rows linked to original documents</span></article>
        <article><small>RECONSTRUCTED SNAPSHOTS</small><strong>{result.snapshots.length.toLocaleString("en-IN")}</strong><span>Event boundaries in requested range</span></article>
        <article><small>MEMBERSHIP INTERVALS</small><strong>{result.intervals.length.toLocaleString("en-IN")}</strong><span>Contiguous [validFrom, validTo) records</span></article>
      </div>
      <div className="pit-hard-gate"><strong>RANKING ELIGIBILITY · BLOCKED</strong><span>{result.rankingEligibilityReasons.join(" ")}</span></div>
      <div className="pit-inspector">
        <div><label><span>Inspect membership as of</span><select value={inspectDate} onChange={(event) => setInspectDate(event.target.value)}>{result.snapshots.map((snapshot) => <option key={snapshot.asOfDate} value={snapshot.asOfDate}>{snapshot.asOfDate} · {snapshot.memberCount} members</option>)}</select></label></div>
        {inspectedSnapshot && <div className="pit-members-preview"><strong>{inspectedSnapshot.memberCount} constituents</strong><div>{inspectedSnapshot.symbols.slice(0, 100).map((symbol) => <span key={symbol}>{symbol}</span>)}</div>{inspectedSnapshot.symbols.length > 100 && <small>Showing first 100 constituents.</small>}</div>}
      </div>
      <div className="pit-intervals-panel"><h4>Membership intervals <span>{result.intervals.length}</span></h4>
        <div className="table-scroll"><table><thead><tr><th>SYMBOL</th><th>VALID FROM</th><th>VALID TO · EXCLUSIVE</th></tr></thead><tbody>{result.intervals.slice(0, 250).map((interval, index) => <tr key={interval.symbol + interval.validFrom + index}><td>{interval.symbol}</td><td>{interval.validFrom}</td><td>{interval.validTo}</td></tr>)}</tbody></table></div>
        {result.intervals.length > 250 && <small>First 250 intervals shown. Full interval set is in the JSON export.</small>}
      </div>
      <div className="pit-source-digest"><h4>Source provenance</h4>{result.sources.map((source) => <div key={source.url + source.sha256}><strong>{source.title}</strong><small>{source.url} · {source.publishedDate ?? "publication date not supplied"}</small><code>SHA-256 · {source.sha256}</code></div>)}</div>
      <p className="pit-result-caveat">The build output is a candidate membership reconstruction only. The coverage start and event ledger were supplied by the operator and have not been independently proven complete. A PASS here means the uploaded structured inputs passed these structural checks; it does not mean the historical universe is accepted for backtesting.</p>
    </section>}

    <section className="pit-archive-library" aria-labelledby="pit-archive-title">
      <div className="pit-archive-heading">
        <div><div className="section-kicker">06 / VERSIONED LOCAL EVIDENCE</div><h3 id="pit-archive-title">PIT reconstruction archive</h3><p>Original baseline, event ledger, source circulars, checksums and reconstruction output stored in this browser.</p></div>
        <div className="pit-storage-badge"><span>STORAGE PERSISTENCE</span><strong>{archiveStorage?.persisted === true ? "GRANTED" : archiveStorage?.persisted === false ? "NOT GRANTED" : "UNKNOWN"}</strong></div>
      </div>
      <div className="pit-storage-meter">
        <span>Browser storage used: <strong>{archiveStorage?.usageBytes !== null && archiveStorage?.usageBytes !== undefined ? bytesLabel(archiveStorage.usageBytes) : "Unavailable"}</strong></span>
        <span>Quota: <strong>{archiveStorage?.quotaBytes ? bytesLabel(archiveStorage.quotaBytes) : "Unavailable"}</strong></span>
      </div>
      {archiveMessage && <div className="pit-archive-message" role="status">{archiveMessage}</div>}
      {result && <div className="pit-save-current">
        <div><strong>Save this reconstruction and all source evidence</strong><small>Original baseline CSV, event ledger CSV, circular PDFs/HTML, SHA-256 checksums, configuration and reconstructed intervals. Local browser storage only.</small></div>
        <button type="button" className="scan-button" disabled={archiveBusy || !baselineFile || !ledgerFile || sourceFiles.length === 0} onClick={() => void saveCurrentArchive()}>{archiveBusy ? "Working…" : "Save evidence package"}</button>
      </div>}
      {archives.length === 0 ? <div className="pit-archive-empty"><strong>No PIT evidence packages saved</strong><span>Build a reconstruction, then save the original source files and result here. Export and retain independent backups.</span></div> :
        <div className="pit-archive-list">{archives.map((archive) => <article className="pit-archive-item" key={archive.archiveId}>
          <div className="pit-archive-main">
            <div className="pit-archive-title"><strong>{archive.indexId} · {archive.requestedStartDate} → {archive.requestedEndDate}</strong><span className={"pit-result-status pit-result-" + archive.status.toLowerCase()}>{archive.status}</span></div>
            <small>{archive.archiveId.slice(0, 22)}… · saved {new Date(archive.createdAt).toLocaleString()}</small>
            <span>{archive.baselineConstituentCount} baseline constituents · {archive.acceptedEventRows} events · {archive.circularDocumentCount} circulars · {bytesLabel(archive.totalBytes)}</span>
            <span>Baseline as-of {archive.baselineDate}</span>
          </div>
          <div className="pit-archive-actions">
            <button type="button" className="export-button" disabled={archiveBusy} onClick={() => void restoreArchive(archive.archiveId)}>↻ Verify &amp; restore</button>
            <button type="button" className="export-button" disabled={archiveBusy} onClick={() => void exportArchiveManifest(archive.archiveId)}>↓ Manifest</button>
            <details className="pit-archive-files"><summary>Original files ({archive.sourceFileNames.length})</summary><div>{archive.sourceFileNames.map((fileName, index) => <button key={archive.archiveId + index} type="button" disabled={archiveBusy} onClick={() => void exportArchiveFile(archive.archiveId, index)}>{fileName}</button>)}</div></details>
            <button type="button" className="export-button pit-archive-delete" disabled={archiveBusy} onClick={() => void removeArchive(archive.archiveId)}>Delete</button>
          </div>
        </article>)}</div>}
      <p className="pit-archive-caveat">Local archive only: clearing browser site data, changing browser profile/device or browser eviction can remove these files. Keep the exported manifest and original circulars in an independent backup. Checksums prove byte consistency after import, not NSE authenticity, event-ledger completeness or redistribution rights.</p>
    </section>
  </section>;
}

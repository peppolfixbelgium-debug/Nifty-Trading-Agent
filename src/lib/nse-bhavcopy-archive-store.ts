import type { NseBhavcopyArchiveAudit } from "./nse-bhavcopy-archive.js";

export const NSE_ARCHIVE_FORMAT = "nifty-trading-agent/nse-bhavcopy-archive" as const;
export const NSE_ARCHIVE_FORMAT_VERSION = 1 as const;
const DATABASE_NAME = "nifty-trading-agent-nse-historical-archive";
const DATABASE_VERSION = 1;
const STORE_NAME = "batches";
const MAX_ARCHIVE_QUOTA_RATIO = 0.85;

export type NseArchiveFileInput = {
  name: string;
  blob: Blob;
  lastModified: number;
  fileDate: string | null;
  status: "PASS" | "LIMITED" | "FAIL";
  acceptedRows: number;
  rejectedRows: number;
  duplicateRows: number;
};

export type StoredNseArchiveFile = NseArchiveFileInput & {
  checksumSha256: string;
};

export type NseArchiveBatchRecord = {
  format: typeof NSE_ARCHIVE_FORMAT;
  formatVersion: typeof NSE_ARCHIVE_FORMAT_VERSION;
  archiveId: string;
  ingestorVersion: string;
  createdAt: string;
  startDate: string;
  endDate: string;
  status: "PASS" | "LIMITED" | "FAIL";
  calendarVersion: string;
  expectedSessionCount: number;
  receivedSessionCount: number;
  sessionFileStatus: "PASS" | "LIMITED" | "FAIL";
  universeCoverageStatus: "PASS" | "NOT_ASSESSED" | "FAIL";
  fileCount: number;
  totalBytes: number;
  acceptedRows: number;
  rejectedRows: number;
  eqRows: number;
  nonEqRowsExcluded: number;
  instrumentCount: number;
  candleCount: number;
  audit: NseBhavcopyArchiveAudit;
  notes: string[];
  files: StoredNseArchiveFile[];
};

export type NseArchiveSummary = Pick<
  NseArchiveBatchRecord,
  "archiveId" | "createdAt" | "startDate" | "endDate" | "status" |
  "fileCount" | "totalBytes" | "acceptedRows" | "rejectedRows" |
  "eqRows" | "instrumentCount" | "candleCount" |
  "sessionFileStatus" | "universeCoverageStatus" |
  "expectedSessionCount" | "receivedSessionCount"
> & { sourceFileNames: string[] };

export type NseArchiveStorageInfo = {
  usageBytes: number | null;
  quotaBytes: number | null;
  persisted: boolean | null;
  availableBytes: number | null;
};

export type NseArchiveSaveReceipt = {
  archiveId: string;
  duplicate: boolean;
  fileCount: number;
  totalBytes: number;
  storage: NseArchiveStorageInfo;
};

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support IndexedDB. Use a standard browser profile, not private browsing."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "archiveId" });
        store.createIndex("createdAt", "createdAt", { unique: false });
        store.createIndex("startDate", "startDate", { unique: false });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open the NSE historical archive."));
    request.onblocked = () => reject(new Error("The NSE archive is blocked by another open tab. Close other application tabs and retry."));
  });
}

export async function sha256Hex(blob: Blob): Promise<string> {
  if (!globalThis.crypto?.subtle) throw new Error("Web Crypto is unavailable; this browser cannot verify archive checksums.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function buildNseArchiveId(
  startDate: string,
  endDate: string,
  files: Array<{ name: string; checksumSha256: string }>
): Promise<string> {
  const isValidIsoDate = (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + "T00:00:00Z");
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
  };
  if (!isValidIsoDate(startDate) || !isValidIsoDate(endDate) || startDate > endDate) {
    throw new Error("Archive dates must form a valid ISO calendar date range.");
  }
  const canonicalFiles = [...files]
    .map((file) => ({ name: file.name.trim(), checksumSha256: file.checksumSha256.toLowerCase() }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.checksumSha256.localeCompare(b.checksumSha256));
  if (canonicalFiles.length === 0 || canonicalFiles.some((file) => !file.name || !/^[a-f0-9]{64}$/.test(file.checksumSha256))) {
    throw new Error("An archive requires at least one named source file with a valid SHA-256 checksum.");
  }
  const canonical = JSON.stringify({
    format: NSE_ARCHIVE_FORMAT,
    formatVersion: NSE_ARCHIVE_FORMAT_VERSION,
    startDate,
    endDate,
    files: canonicalFiles
  });
  const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function estimateStorage(): Promise<NseArchiveStorageInfo> {
  const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
  let estimate: StorageEstimate | undefined;
  let persisted: boolean | null = null;
  try {
    estimate = storage?.estimate ? await storage.estimate() : undefined;
  } catch {
    estimate = undefined;
  }
  try {
    persisted = storage?.persisted ? await storage.persisted() : null;
  } catch {
    persisted = null;
  }
  const usageBytes = typeof estimate?.usage === "number" ? estimate.usage : null;
  const quotaBytes = typeof estimate?.quota === "number" ? estimate.quota : null;
  return {
    usageBytes,
    quotaBytes,
    persisted,
    availableBytes: usageBytes !== null && quotaBytes !== null ? Math.max(0, quotaBytes - usageBytes) : null
  };
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

export async function listNseArchiveBatches(): Promise<NseArchiveSummary[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const records = await requestResult(transaction.objectStore(STORE_NAME).getAll() as IDBRequest<NseArchiveBatchRecord[]>);
    return records
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ files, audit: _audit, notes: _notes, ...summary }) => ({ ...summary, sourceFileNames: files.map((file) => file.name) }));
  } finally {
    database.close();
  }
}

export async function loadNseArchiveBatch(archiveId: string): Promise<NseArchiveBatchRecord | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    return await requestResult(transaction.objectStore(STORE_NAME).get(archiveId) as IDBRequest<NseArchiveBatchRecord | undefined>) ?? null;
  } finally {
    database.close();
  }
}

export async function saveNseArchiveBatch(input: {
  startDate: string;
  endDate: string;
  status: NseArchiveBatchRecord["status"];
  audit: NseBhavcopyArchiveAudit;
  notes: string[];
  acceptedRows: number;
  rejectedRows: number;
  eqRows: number;
  nonEqRowsExcluded: number;
  instrumentCount: number;
  candleCount: number;
  files: NseArchiveFileInput[];
}): Promise<NseArchiveSaveReceipt> {
  if (input.files.length === 0) throw new Error("No source files were supplied to the archive.");
  const filesWithChecksums = await Promise.all(input.files.map(async (file) => ({
    ...file,
    checksumSha256: await sha256Hex(file.blob)
  })));
  const archiveId = await buildNseArchiveId(input.startDate, input.endDate, filesWithChecksums);
  const totalBytes = filesWithChecksums.reduce((total, file) => total + file.blob.size, 0);

  const database = await openDatabase();
  try {
    const readTransaction = database.transaction(STORE_NAME, "readonly");
    const existing = await requestResult(readTransaction.objectStore(STORE_NAME).get(archiveId) as IDBRequest<NseArchiveBatchRecord | undefined>);
    if (existing) {
      return {
        archiveId,
        duplicate: true,
        fileCount: existing.fileCount,
        totalBytes: existing.totalBytes,
        storage: await estimateStorage()
      };
    }

    const storageBefore = await estimateStorage();
    if (storageBefore.availableBytes !== null &&
        storageBefore.usageBytes !== null &&
        storageBefore.quotaBytes !== null &&
        storageBefore.usageBytes + totalBytes > storageBefore.quotaBytes * MAX_ARCHIVE_QUOTA_RATIO) {
      throw new Error("Not enough safe browser storage headroom for this batch. Export or delete old archive batches, or import a smaller date range.");
    }

    const record: NseArchiveBatchRecord = {
      format: NSE_ARCHIVE_FORMAT,
      formatVersion: NSE_ARCHIVE_FORMAT_VERSION,
      archiveId,
      ingestorVersion: "nse-bhavcopy-ingestion/1",
      createdAt: new Date().toISOString(),
      startDate: input.startDate,
      endDate: input.endDate,
      status: input.status,
      calendarVersion: input.audit.calendarVersion,
      expectedSessionCount: input.audit.expectedSessionCount,
      receivedSessionCount: input.audit.receivedUniqueSessionCount,
      sessionFileStatus: input.audit.sessionFileStatus,
      universeCoverageStatus: input.audit.universeCoverageStatus,
      fileCount: filesWithChecksums.length,
      totalBytes,
      acceptedRows: input.acceptedRows,
      rejectedRows: input.rejectedRows,
      eqRows: input.eqRows,
      nonEqRowsExcluded: input.nonEqRowsExcluded,
      instrumentCount: input.instrumentCount,
      candleCount: input.candleCount,
      audit: input.audit,
      notes: input.notes,
      files: filesWithChecksums
    };

    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).add(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not commit the NSE archive batch."));
      transaction.onabort = () => reject(transaction.error ?? new Error("NSE archive transaction was aborted."));
    });

    try {
      if (navigator.storage?.persist) await navigator.storage.persist();
    } catch {
      // Quota persistence is a browser decision; the batch remains in IndexedDB.
    }
    return {
      archiveId,
      duplicate: false,
      fileCount: record.fileCount,
      totalBytes,
      storage: await estimateStorage()
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error("The browser denied the archive write because its storage quota is exhausted. Export or delete older batches and retry.");
    }
    throw error;
  } finally {
    database.close();
  }
}

export async function verifyNseArchiveFile(file: StoredNseArchiveFile): Promise<boolean> {
  return await sha256Hex(file.blob) === file.checksumSha256;
}

export async function deleteNseArchiveBatch(archiveId: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(archiveId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the NSE archive batch."));
      transaction.onabort = () => reject(transaction.error ?? new Error("NSE archive deletion was aborted."));
    });
  } finally {
    database.close();
  }
}

export async function getNseArchiveStorageInfo(): Promise<NseArchiveStorageInfo> {
  return estimateStorage();
}

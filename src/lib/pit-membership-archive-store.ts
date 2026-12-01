import type { PitMembershipBuildResult } from "./point-in-time-membership.js";
import { sha256Hex } from "./nse-bhavcopy-archive-store.js";

export const PIT_ARCHIVE_FORMAT = "nifty-trading-agent/pit-membership-evidence" as const;
export const PIT_ARCHIVE_FORMAT_VERSION = 1 as const;
const DATABASE_NAME = "nifty-trading-agent-pit-membership-archive";
const DATABASE_VERSION = 1;
const STORE_NAME = "reconstructions";
const MAX_SAFE_QUOTA_RATIO = 0.85;
const MAX_BATCH_BYTES = 50 * 1024 * 1024;
const MAX_FILE_BYTES = 20 * 1024 * 1024;

export type PitEvidenceRole = "baseline" | "event-ledger" | "circular";

export type PitArchiveConfig = {
  indexId: string;
  targetSize: number | null;
  requestedStartDate: string;
  requestedEndDate: string;
  sourceCoverageFrom: string;
  baselineDate: string;
  baselineTitle: string;
  baselineUrl: string;
  baselinePublishedDate: string | null;
};

export type PitEvidenceFileInput = {
  role: PitEvidenceRole;
  name: string;
  blob: Blob;
  lastModified: number;
  mimeType: string;
};

export type StoredPitEvidenceFile = PitEvidenceFileInput & {
  sha256: string;
};

export type PitMembershipArchiveRecord = {
  format: typeof PIT_ARCHIVE_FORMAT;
  formatVersion: typeof PIT_ARCHIVE_FORMAT_VERSION;
  archiveId: string;
  createdAt: string;
  engineVersion: string;
  config: PitArchiveConfig;
  result: PitMembershipBuildResult;
  baselineConstituentCount: number;
  acceptedEventRows: number;
  circularDocumentCount: number;
  totalBytes: number;
  files: StoredPitEvidenceFile[];
};

export type PitMembershipArchiveSummary = {
  archiveId: string;
  createdAt: string;
  indexId: string;
  requestedStartDate: string;
  requestedEndDate: string;
  baselineDate: string;
  status: "PASS" | "LIMITED" | "FAIL";
  baselineConstituentCount: number;
  acceptedEventRows: number;
  circularDocumentCount: number;
  totalBytes: number;
  sourceFileNames: string[];
};

export type PitArchiveStorageInfo = {
  usageBytes: number | null;
  quotaBytes: number | null;
  availableBytes: number | null;
  persisted: boolean | null;
};

export type PitArchiveSaveReceipt = {
  archiveId: string;
  duplicate: boolean;
  fileCount: number;
  totalBytes: number;
  storage: PitArchiveStorageInfo;
};

function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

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
        store.createIndex("indexId", "indexId", { unique: false });
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open the point-in-time evidence archive."));
    request.onblocked = () => reject(new Error("The point-in-time archive is blocked by another open tab."));
  });
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
  });
}

async function storageInfo(): Promise<PitArchiveStorageInfo> {
  let usageBytes: number | null = null;
  let quotaBytes: number | null = null;
  let persisted: boolean | null = null;
  const storage = typeof navigator !== "undefined" ? navigator.storage : undefined;
  try {
    const estimate = await storage?.estimate?.();
    usageBytes = typeof estimate?.usage === "number" ? estimate.usage : null;
    quotaBytes = typeof estimate?.quota === "number" ? estimate.quota : null;
  } catch {
    // Unsupported browser storage estimate remains UNKNOWN.
  }
  try {
    persisted = storage?.persisted ? await storage.persisted() : null;
  } catch {
    persisted = null;
  }
  return {
    usageBytes,
    quotaBytes,
    availableBytes: usageBytes !== null && quotaBytes !== null ? Math.max(0, quotaBytes - usageBytes) : null,
    persisted
  };
}

export async function buildPitMembershipArchiveId(
  config: PitArchiveConfig,
  files: Array<{ role: PitEvidenceRole; name: string; sha256: string }>
): Promise<string> {
  if (!isIsoDate(config.requestedStartDate) || !isIsoDate(config.requestedEndDate) ||
      !isIsoDate(config.sourceCoverageFrom) || !isIsoDate(config.baselineDate) ||
      config.requestedStartDate > config.requestedEndDate ||
      config.requestedEndDate > config.baselineDate) {
    throw new Error("Archive configuration contains an invalid date range or a request after its baseline.");
  }
  const normalizedFiles = [...files]
    .map((file) => ({ role: file.role, name: file.name.trim(), sha256: file.sha256.toLowerCase() }))
    .sort((a, b) => a.role.localeCompare(b.role) || a.name.localeCompare(b.name) || a.sha256.localeCompare(b.sha256));
  const baselineCount = normalizedFiles.filter((file) => file.role === "baseline").length;
  const ledgerCount = normalizedFiles.filter((file) => file.role === "event-ledger").length;
  const circularCount = normalizedFiles.filter((file) => file.role === "circular").length;
  if (baselineCount !== 1 || ledgerCount !== 1 || circularCount < 1) {
    throw new Error("A PIT archive requires exactly one baseline CSV, exactly one event-ledger CSV and at least one original circular document.");
  }
  if (normalizedFiles.some((file) => !file.name || !/^[a-f0-9]{64}$/.test(file.sha256))) {
    throw new Error("Every source file must have a filename and a valid SHA-256 checksum.");
  }
  if (new Set(normalizedFiles.map((file) => file.name.toLowerCase())).size !== normalizedFiles.length) {
    throw new Error("PIT archive source filenames must be unique across the baseline, ledger and circular documents.");
  }
  const canonical = JSON.stringify({
    format: PIT_ARCHIVE_FORMAT,
    formatVersion: PIT_ARCHIVE_FORMAT_VERSION,
    config: {
      indexId: config.indexId.trim().toUpperCase(),
      targetSize: config.targetSize,
      requestedStartDate: config.requestedStartDate,
      requestedEndDate: config.requestedEndDate,
      sourceCoverageFrom: config.sourceCoverageFrom,
      baselineDate: config.baselineDate,
      baselineTitle: config.baselineTitle.trim(),
      baselineUrl: config.baselineUrl.trim(),
      baselinePublishedDate: config.baselinePublishedDate
    },
    files: normalizedFiles
  });
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function savePitMembershipArchive(input: {
  config: PitArchiveConfig;
  result: PitMembershipBuildResult;
  baselineConstituentCount: number;
  acceptedEventRows: number;
  files: PitEvidenceFileInput[];
}): Promise<PitArchiveSaveReceipt> {
  if (input.files.length < 3) throw new Error("Attach the baseline CSV, event ledger and original circular documents before archiving.");
  if (input.files.some((file) => file.blob.size > MAX_FILE_BYTES)) {
    throw new Error("One or more evidence files exceed the 20 MB per-file archive limit.");
  }
  if (input.files.reduce((total, file) => total + file.blob.size, 0) > MAX_BATCH_BYTES) {
    throw new Error("The PIT evidence archive exceeds the 50 MB per-run limit.");
  }
  const files = await Promise.all(input.files.map(async (file) => ({
    ...file,
    sha256: await sha256Hex(file.blob)
  })));
  const archiveId = await buildPitMembershipArchiveId(input.config, files);
  const totalBytes = files.reduce((total, file) => total + file.blob.size, 0);

  const database = await openDatabase();
  try {
    const readTransaction = database.transaction(STORE_NAME, "readonly");
    const existing = await requestResult(readTransaction.objectStore(STORE_NAME).get(archiveId) as IDBRequest<PitMembershipArchiveRecord | undefined>);
    if (existing) {
      return {
        archiveId,
        duplicate: true,
        fileCount: existing.files.length,
        totalBytes: existing.totalBytes,
        storage: await storageInfo()
      };
    }

    const before = await storageInfo();
    if (before.usageBytes !== null && before.quotaBytes !== null &&
        before.usageBytes + totalBytes > before.quotaBytes * MAX_SAFE_QUOTA_RATIO) {
      throw new Error("Not enough safe browser storage headroom. Export original evidence files and remove older local runs, or archive a smaller source set.");
    }

    const record: PitMembershipArchiveRecord = {
      format: PIT_ARCHIVE_FORMAT,
      formatVersion: PIT_ARCHIVE_FORMAT_VERSION,
      archiveId,
      createdAt: new Date().toISOString(),
      engineVersion: "point-in-time-membership/1",
      config: input.config,
      result: input.result,
      baselineConstituentCount: input.baselineConstituentCount,
      acceptedEventRows: input.acceptedEventRows,
      circularDocumentCount: files.filter((file) => file.role === "circular").length,
      totalBytes,
      files
    };

    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).add(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not commit the PIT evidence archive."));
      transaction.onabort = () => reject(transaction.error ?? new Error("PIT evidence archive transaction was aborted."));
    });

    try {
      if (typeof navigator !== "undefined" && navigator.storage?.persist) await navigator.storage.persist();
    } catch {
      // Browser may deny persistent storage; UI reports current persistence status.
    }
    return {
      archiveId,
      duplicate: false,
      fileCount: files.length,
      totalBytes,
      storage: await storageInfo()
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === "QuotaExceededError") {
      throw new Error("Browser storage quota is exhausted. Export your source documents and remove old runs before retrying.");
    }
    throw error;
  } finally {
    database.close();
  }
}

export async function listPitMembershipArchives(): Promise<PitMembershipArchiveSummary[]> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const records = await requestResult(transaction.objectStore(STORE_NAME).getAll() as IDBRequest<PitMembershipArchiveRecord[]>);
    return records
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map((record) => ({
        archiveId: record.archiveId,
        createdAt: record.createdAt,
        indexId: record.config.indexId,
        requestedStartDate: record.config.requestedStartDate,
        requestedEndDate: record.config.requestedEndDate,
        baselineDate: record.config.baselineDate,
        status: record.result.status,
        baselineConstituentCount: record.baselineConstituentCount,
        acceptedEventRows: record.acceptedEventRows,
        circularDocumentCount: record.circularDocumentCount,
        totalBytes: record.totalBytes,
        sourceFileNames: record.files.map((file) => file.name)
      }));
  } finally {
    database.close();
  }
}

export async function loadPitMembershipArchive(archiveId: string): Promise<PitMembershipArchiveRecord | null> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    return await requestResult(transaction.objectStore(STORE_NAME).get(archiveId) as IDBRequest<PitMembershipArchiveRecord | undefined>) ?? null;
  } finally {
    database.close();
  }
}

export async function verifyPitMembershipArchive(record: PitMembershipArchiveRecord): Promise<{
  valid: boolean;
  verifiedFiles: number;
  failedFiles: string[];
}> {
  const failures: string[] = [];
  for (const file of record.files) {
    if (await sha256Hex(file.blob) !== file.sha256) failures.push(file.name);
  }
  return { valid: failures.length === 0, verifiedFiles: record.files.length - failures.length, failedFiles: failures };
}

export async function deletePitMembershipArchive(archiveId: string): Promise<void> {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      transaction.objectStore(STORE_NAME).delete(archiveId);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not delete the PIT membership archive."));
      transaction.onabort = () => reject(transaction.error ?? new Error("PIT archive deletion was aborted."));
    });
  } finally {
    database.close();
  }
}

export async function getPitMembershipArchiveStorageInfo(): Promise<PitArchiveStorageInfo> {
  return storageInfo();
}

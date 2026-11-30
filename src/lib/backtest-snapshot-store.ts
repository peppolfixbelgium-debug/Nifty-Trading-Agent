import type { BacktestDataSnapshot } from "./backtest-snapshot.js";

type StoredSnapshot = {
  snapshotId: string;
  createdAt: string;
  byteLength: number;
  snapshot: BacktestDataSnapshot;
};

export type BacktestSnapshotReceipt = {
  snapshotId: string;
  byteLength: number;
  retainedCount: number;
  retainedBytes: number;
};

const DATABASE_NAME = "nifty-trading-agent-local-archive";
const DATABASE_VERSION = 1;
const STORE_NAME = "backtest-snapshots";
const MAX_SNAPSHOTS = 10;
const MAX_SINGLE_SNAPSHOT_BYTES = 24 * 1024 * 1024;
const MAX_TOTAL_ARCHIVE_BYTES = 64 * 1024 * 1024;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("This browser does not support local IndexedDB storage."));
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "snapshotId" });
        store.createIndex("createdAt", "createdAt", { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Could not open the local backtest archive."));
    request.onblocked = () => reject(new Error("The local backtest archive is blocked by another open tab."));
  });
}

export type BacktestSnapshotSummary = {
  snapshotId: string;
  createdAt: string;
  byteLength: number;
  datasetCount: number;
  candleCount: number;
};

export async function listBacktestSnapshots(): Promise<BacktestSnapshotSummary[]> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).getAll() as IDBRequest<StoredSnapshot[]>;
      request.onsuccess = () => {
        resolve([...request.result]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .map((record) => ({
            snapshotId: record.snapshotId,
            createdAt: record.createdAt,
            byteLength: record.byteLength,
            datasetCount: record.snapshot.datasetCount,
            candleCount: record.snapshot.candleCount
          })));
      };
      request.onerror = () => reject(request.error ?? new Error("Could not read the local backtest archive."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not read the local backtest archive."));
    });
  } finally {
    database.close();
  }
}

export async function loadBacktestSnapshot(snapshotId: string): Promise<BacktestDataSnapshot | null> {
  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readonly");
      const request = transaction.objectStore(STORE_NAME).get(snapshotId) as IDBRequest<StoredSnapshot | undefined>;
      request.onsuccess = () => resolve(request.result?.snapshot ?? null);
      request.onerror = () => reject(request.error ?? new Error("Could not open the saved backtest snapshot."));
      transaction.onerror = () => reject(transaction.error ?? new Error("Could not open the saved backtest snapshot."));
    });
  } finally {
    database.close();
  }
}

export async function saveBacktestSnapshot(snapshot: BacktestDataSnapshot): Promise<BacktestSnapshotReceipt> {
  const serialized = JSON.stringify(snapshot);
  const byteLength = new Blob([serialized], { type: "application/json" }).size;
  if (byteLength > MAX_SINGLE_SNAPSHOT_BYTES) {
    throw new Error("This snapshot exceeds the 24 MB per-file browser archive limit. Exporting it as a file is still available.");
  }

  const database = await openDatabase();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, "readwrite");
      const store = transaction.objectStore(STORE_NAME);
      let receipt: BacktestSnapshotReceipt | null = null;
      let requestFailure: Error | null = null;

      store.put({
        snapshotId: snapshot.snapshotId,
        createdAt: snapshot.createdAt,
        byteLength,
        snapshot
      } satisfies StoredSnapshot);

      const allRequest = store.getAll() as IDBRequest<StoredSnapshot[]>;
      allRequest.onsuccess = () => {
        const records = [...allRequest.result].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        let retainedCount = 0;
        let retainedBytes = 0;
        for (const record of records) {
          const fits = retainedCount < MAX_SNAPSHOTS &&
            retainedBytes + record.byteLength <= MAX_TOTAL_ARCHIVE_BYTES;
          if (fits) {
            retainedCount += 1;
            retainedBytes += record.byteLength;
          } else {
            store.delete(record.snapshotId);
          }
        }
        receipt = {
          snapshotId: snapshot.snapshotId,
          byteLength,
          retainedCount,
          retainedBytes
        };
      };
      allRequest.onerror = () => {
        requestFailure = allRequest.error ?? new Error("Could not apply archive retention limits.");
        transaction.abort();
      };
      transaction.oncomplete = () => {
        if (receipt) resolve(receipt);
        else reject(requestFailure ?? new Error("The local backtest archive did not confirm the save."));
      };
      transaction.onerror = () => reject(transaction.error ?? requestFailure ?? new Error("Could not save the backtest snapshot."));
      transaction.onabort = () => reject(transaction.error ?? requestFailure ?? new Error("The local backtest archive transaction was aborted."));
    });
  } finally {
    database.close();
  }
}

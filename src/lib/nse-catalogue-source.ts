import { parseNseListings, type Listing } from "./market-catalogue.js";

export type CatalogueSnapshot = { rows: Listing[]; at: number; stale: boolean };
const TTL = 60 * 60 * 1000;
const RETRY_DELAY = 30_000;

// Shared within a function instance; separate serverless instances may have separate caches.
export function createCatalogueLoader(fetcher: typeof fetch = fetch, now = Date.now) {
  let cache: CatalogueSnapshot | null = null;
  let pending: Promise<CatalogueSnapshot> | null = null;
  let retryAfter = 0;
  async function refresh(): Promise<CatalogueSnapshot> {
    try {
      const response = await fetcher("https://archives.nseindia.com/content/equities/EQUITY_L.csv", { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw Error("NSE catalogue unavailable");
      const rows = parseNseListings(await response.text());
      if (!rows.length) throw Error("Invalid NSE catalogue");
      cache = { rows, at: now(), stale: false };
      return cache;
    } catch {
      retryAfter = now() + RETRY_DELAY;
      if (cache) return { ...cache, stale: true };
      throw Error("NSE listing file unavailable. Retry later.");
    }
  }
  return async function load(): Promise<CatalogueSnapshot> {
    if (cache && now() - cache.at < TTL) return cache;
    if (now() < retryAfter) {
      if (cache) return { ...cache, stale: true };
      throw Error("NSE listing file unavailable. Retry later.");
    }
    if (!pending) pending = refresh().finally(() => { pending = null; });
    return pending;
  };
}
export const getNseCatalogue = createCatalogueLoader();

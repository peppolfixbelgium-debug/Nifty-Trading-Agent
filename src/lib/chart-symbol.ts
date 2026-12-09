import { isResearchTicker } from "./workspace-search.js";
import type { Listing } from "./market-catalogue.js";
export function normalizeChartTicker(value: string): string | null {
  const ticker = value.trim().toUpperCase().replace(/\.NS$/, "");
  return isResearchTicker(ticker) ? ticker + ".NS" : null;
}
export function listingChartSymbol(listing: Listing): string | null {
  return listing.exchange === "NSE" && listing.series === "EQ" && isResearchTicker(listing.symbol)
    ? listing.symbol + ".NS" : null;
}

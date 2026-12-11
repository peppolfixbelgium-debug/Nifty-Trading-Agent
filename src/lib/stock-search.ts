import { UNIVERSE } from "./universe.js";

/** Resolve the displayed suggestions, exact ticker, or exact company name. */
export function resolveStockSearch(input: string): string | null {
  const query = input.trim().toUpperCase();
  if (!query) return null;
  const exact = UNIVERSE.find(stock => {
    const ticker = stock.symbol.replace(/\.NS$/, "").toUpperCase();
    return query === ticker || query === stock.symbol.toUpperCase() ||
      query === stock.name.toUpperCase() ||
      query === (ticker + " · " + stock.name).toUpperCase();
  });
  return exact?.symbol.replace(/\.NS$/, "") ?? null;
}

import { UNIVERSE } from "./universe.js";
import { listingChartSymbol } from "./chart-symbol.js";
import { isResearchTicker } from "./workspace-search.js";
import type { Listing } from "./market-catalogue.js";

export const NOTEBOOK_KEY = "nifty-v2-notebook-v1";
export type ResearchNote = { symbol: string; note: string; savedAt: string; directory?: { name: string; listedAt: string } };
const curated = (symbol: string) => UNIVERSE.find(s => s.symbol === symbol);
const validDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const validName = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0 && value.length <= 250;
export function notebookName(note: ResearchNote): string {
  return curated(note.symbol)?.name ?? note.directory?.name ?? note.symbol.replace(/\.NS$/, "");
}
export function directoryNote(listing: Listing, listedAt: string): ResearchNote | null {
  if (!listing || typeof listing.symbol !== "string") return null;
  const symbol = listingChartSymbol(listing);
  if (!symbol || !validName(listing.name) || !validDate(listedAt)) return null;
  return { symbol, note: "", savedAt: new Date().toISOString(), directory: { name: listing.name.trim(), listedAt } };
}
function isNote(value: unknown): value is ResearchNote {
  if (!value || typeof value !== "object") return false;
  const n = value as ResearchNote;
  return typeof n.symbol === "string" && n.symbol.endsWith(".NS") && isResearchTicker(n.symbol.slice(0,-3)) &&
    typeof n.note === "string" && n.note.length <= 2000 && validDate(n.savedAt) &&
    (n.directory === undefined ? !!curated(n.symbol) : !!n.directory && validName(n.directory.name) && validDate(n.directory.listedAt));
}
// Never overwrite malformed storage with an empty notebook. Keep the existing key and
// support the original curated-only record format without a destructive migration.
export function decodeNotebook(raw: string | null): ResearchNote[] {
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows) || !rows.every(isNote) || new Set(rows.map(n=>n.symbol)).size !== rows.length) throw Error("Invalid research notebook");
  return rows.map(({symbol,note,savedAt,directory}) => ({symbol,note,savedAt,...(directory ? {directory:{name:directory.name,listedAt:directory.listedAt}} : {})}));
}
export function saveResearchNote(notes: ResearchNote[], symbol: string, note: string, savedAt = new Date().toISOString()): ResearchNote[] {
  const existing = notes.find(n=>n.symbol===symbol);
  const next = {...existing,symbol,note:note.slice(0,2000),savedAt};
  if (!isNote(next)) return notes;
  return [next,...notes.filter(n => n.symbol !== symbol)];
}
export function pinDirectoryNote(notes: ResearchNote[], listing: Listing, listedAt: string): ResearchNote[] {
  const candidate = directoryNote(listing,listedAt);
  return !candidate || notes.some(n=>n.symbol===candidate.symbol) ? notes : [candidate,...notes];
}
export function filterNotebook(notes: readonly ResearchNote[], query: string, filter: "all"|"todo"|"recorded") {
  const q = query.trim().toLowerCase();
  return notes.filter(n => (filter==="all" || (filter==="recorded")===!!n.note.trim()) &&
    (n.symbol+" "+notebookName(n)+" "+n.note).toLowerCase().includes(q));
}

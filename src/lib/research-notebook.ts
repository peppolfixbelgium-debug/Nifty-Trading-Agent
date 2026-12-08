import { UNIVERSE } from "./universe.js";
export const NOTEBOOK_KEY = "nifty-v2-notebook-v1";
export type ResearchNote = { symbol: string; note: string; savedAt: string };
export function decodeNotebook(raw: string | null): ResearchNote[] {
  try {
    const rows: unknown = JSON.parse(raw ?? "[]");
    if (!Array.isArray(rows)) return [];
    const seen = new Set<string>();
    return rows.filter((entry): entry is ResearchNote => {
      if (!entry || !UNIVERSE.some(s => s.symbol === entry.symbol) || typeof entry.note !== "string" || entry.note.length > 2000 || typeof entry.savedAt !== "string" || !Number.isFinite(Date.parse(entry.savedAt)) || seen.has(entry.symbol)) return false;
      seen.add(entry.symbol); return true;
    }).map(({symbol,note,savedAt}) => ({symbol,note,savedAt}));
  } catch { return []; }
}
export function saveResearchNote(notes: ResearchNote[], symbol: string, note: string, savedAt = new Date().toISOString()): ResearchNote[] {
  if (!UNIVERSE.some(s => s.symbol === symbol)) return notes;
  return [{symbol,note:note.slice(0,2000),savedAt},...notes.filter(n => n.symbol !== symbol)];
}

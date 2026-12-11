import { isResearchTicker } from "./workspace-search.js";

export const PAPER_KEY = "nifty-v2-paper-journal";
export const PAPER_LIMIT = 100;
export type PaperPosition = {
  id: string; symbol: string; quantity: number; entryPaise: number; entryFeePaise: number;
  openedAt: string; thesis: string;
  exitPaise?: number; exitFeePaise?: number; closedAt?: string;
};
const validDate = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const MAX_PRICE = 100_000_000; // ₹1m per share
const MAX_FEE = 100_000_000;
export function parsePaise(value: string, allowZero = false): number | null {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return integer(amount, allowZero ? 0 : 1, MAX_PRICE) ? amount : null;
}
export function parseQuantity(value: string): number | null {
  return /^\d{1,6}$/.test(value.trim()) && integer(Number(value), 1, 100000) ? Number(value) : null;
}
export function paperPositionValid(value: unknown): value is PaperPosition {
  if (!value || typeof value !== "object") return false;
  const p = value as PaperPosition;
  return typeof p.id === "string" && p.id.length > 0 && p.id.length <= 100 &&
    typeof p.symbol === "string" && isResearchTicker(p.symbol) &&
    integer(p.quantity, 1, 100000) && integer(p.entryPaise, 1, MAX_PRICE) &&
    integer(p.entryFeePaise, 0, MAX_FEE) && validDate(p.openedAt) &&
    typeof p.thesis === "string" && p.thesis.length <= 1000 &&
    (p.closedAt === undefined ? p.exitPaise === undefined && p.exitFeePaise === undefined :
      validDate(p.closedAt) && Date.parse(p.closedAt) >= Date.parse(p.openedAt) &&
      integer(p.exitPaise, 1, MAX_PRICE) && integer(p.exitFeePaise, 0, MAX_FEE));
}
export function decodePaper(raw: string | null): PaperPosition[] {
  if (raw === null) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || parsed.length > PAPER_LIMIT || !parsed.every(paperPositionValid) ||
      new Set(parsed.map(p => p.id)).size !== parsed.length) throw new Error("Invalid paper journal");
  return parsed;
}
export function closePaper(p: PaperPosition, exitPaise: number, exitFeePaise: number, closedAt: string): PaperPosition {
  const next = { ...p, exitPaise, exitFeePaise, closedAt };
  if (p.closedAt || !paperPositionValid(next)) throw new Error("Invalid hypothetical exit");
  return next;
}
export function realizedPaise(p: PaperPosition): number | null {
  if (!p.closedAt || p.exitPaise === undefined || p.exitFeePaise === undefined) return null;
  return (p.exitPaise - p.entryPaise) * p.quantity - p.entryFeePaise - p.exitFeePaise;
}
export function paperSummary(positions: readonly PaperPosition[]) {
  let open = 0, closed = 0, entryExposurePaise = 0, netPaise = 0, feesPaise = 0;
  for (const p of positions) {
    const realized = realizedPaise(p);
    if (realized === null) { open++; entryExposurePaise += p.entryPaise * p.quantity; }
    else { closed++; netPaise += realized; }
    feesPaise += p.entryFeePaise + (p.exitFeePaise ?? 0);
  }
  return { open, closed, entryExposurePaise, netPaise, feesPaise };
}

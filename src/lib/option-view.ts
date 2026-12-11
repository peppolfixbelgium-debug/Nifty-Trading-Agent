type OiRow = { strike: number | null; call: { oi: number | null } | null; put: { oi: number | null } | null };
export function optionOiMetrics(rows: readonly OiRow[]) {
  const valid = (v: number | null | undefined): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
  const complete = rows.filter(row => row.strike != null && Number.isFinite(row.strike) && valid(row.call?.oi) && valid(row.put?.oi)).length;
  if (!rows.length || complete !== rows.length) return { complete, pcr: null, maxPain: null };
  const calls = rows.reduce((sum, row) => sum + row.call!.oi!, 0);
  const puts = rows.reduce((sum, row) => sum + row.put!.oi!, 0);
  let maxPain: number | null = null;
  let lowest = Infinity;
  if (calls + puts > 0) {
    for (const candidate of rows) {
      const strike = candidate.strike!;
      const pain = rows.reduce((sum, row) => sum + Math.max(0, strike - row.strike!) * row.call!.oi! + Math.max(0, row.strike! - strike) * row.put!.oi!, 0);
      if (pain < lowest) { lowest = pain; maxPain = strike; }
    }
  }
  return { complete, pcr: calls > 0 ? puts / calls : null, maxPain };
}

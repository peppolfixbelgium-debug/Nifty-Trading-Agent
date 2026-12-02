import type { Candle } from "./types.js";

export type DailyExitReason = "STOP" | "TARGET" | "TIME_EXIT" | "END_OF_DATA";
export type DailyExitDecision = { exitPrice: number; exitReason: DailyExitReason };

/**
 * Resolve a long position against one completed OHLC bar.
 * A stop-market order gaps through at the open and receives the adverse open.
 * A resting target is conservatively credited at its limit, not at a better gap open.
 * If both levels are touched intraday and sequencing is unknowable, stop wins.
 */
export function resolveDailyExit(input: {
  candle: Pick<Candle, "open" | "high" | "low" | "close">;
  stop: number;
  target: number;
  heldSessions: number;
  maxHoldingSessions: number;
  isLastSession: boolean;
}): DailyExitDecision | null {
  const { candle, stop, target, heldSessions, maxHoldingSessions, isLastSession } = input;
  const prices = [candle.open, candle.high, candle.low, candle.close, stop, target];
  if (!prices.every((value) => Number.isFinite(value) && value > 0)) return null;
  if (candle.high < candle.low || candle.high < Math.max(candle.open, candle.close) ||
      candle.low > Math.min(candle.open, candle.close) || stop >= target) return null;

  if (candle.open <= stop) return { exitPrice: candle.open, exitReason: "STOP" };
  // Do not assume price improvement on a gap-through target; fill at the limit.
  if (candle.open >= target) return { exitPrice: target, exitReason: "TARGET" };
  if (candle.low <= stop && candle.high >= target) return { exitPrice: stop, exitReason: "STOP" };
  if (candle.low <= stop) return { exitPrice: stop, exitReason: "STOP" };
  if (candle.high >= target) return { exitPrice: target, exitReason: "TARGET" };
  if (heldSessions >= maxHoldingSessions) return { exitPrice: candle.close, exitReason: "TIME_EXIT" };
  if (isLastSession) return { exitPrice: candle.close, exitReason: "END_OF_DATA" };
  return null;
}

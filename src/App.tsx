import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import PremiumSelect from "./components/PremiumSelect";
import MarketChart from "./components/MarketChart";
import OptionsDesk from "./components/OptionsDesk";
import LongTermInvestorDesk from "./components/LongTermInvestorDesk";
import NseDataImportWorkbench from "./components/NseDataImportWorkbench";
import type { BacktestResponse, BacktestTrade } from "./lib/backtest-engine.js";
import type { BacktestDataSnapshot } from "./lib/backtest-snapshot.js";
import {
  listBacktestSnapshots,
  loadBacktestSnapshot,
  saveBacktestSnapshot,
  type BacktestSnapshotSummary
} from "./lib/backtest-snapshot-store.js";
import type { OpportunityScanResponse } from "./lib/opportunity-types.js";
import type { MarketRegime, ScanAction, ScanResponse, ScanResult } from "./lib/types";

type Filter = "ALL" | "TRIGGERED" | "WATCH" | "AVOID";
type Page = "overview" | "research" | "institutional" | "charts" | "options" | "scanner" | "strategy" | "backtest" | "data";
const PAGE_OPTIONS: Array<{ id: Page; label: string }> = [
  { id: "overview", label: "Command center" }, { id: "research", label: "Stock research" },
  { id: "institutional", label: "Institutional flow" }, { id: "charts", label: "Market charts" },
  { id: "options", label: "Options lab" }, { id: "scanner", label: "Opportunity scanner" },
  { id: "strategy", label: "Strategy lab" }, { id: "backtest", label: "Historical backtest" },
  { id: "data", label: "Data workbench" }
];
function readPageFromLocation(): Page {
  const value = new URLSearchParams(window.location.search).get("view");
  return PAGE_OPTIONS.some((page) => page.id === value) ? value as Page : "overview";
}

const inr0 = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const integer = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const fixed = (value: number | null, digits = 2) =>
  value === null || !Number.isFinite(value) ? "—" : value.toLocaleString("en-IN", { maximumFractionDigits: digits, minimumFractionDigits: digits });
const pct = (value: number | null) =>
  value === null || !Number.isFinite(value) ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
const actionLabel: Record<ScanAction, string> = {
  TRIGGERED: "Triggered",
  WATCH: "Watch",
  AVOID: "Avoid",
  INSUFFICIENT_DATA: "Need data",
  ERROR: "Data error"
};
const actionOrder: Record<ScanAction, number> = {
  TRIGGERED: 0, WATCH: 1, AVOID: 2, INSUFFICIENT_DATA: 3, ERROR: 4
};
const regimeLabel: Record<MarketRegime, string> = {
  BULLISH: "Bullish", MIXED: "Mixed", BEARISH: "Bearish", UNAVAILABLE: "Unavailable"
};

function downloadCsv(rows: ScanResult[]) {
  const columns: Array<keyof ScanResult> = [
    "symbol", "name", "action", "reason", "lastPrice", "changePct", "sma20", "sma50",
    "sma200", "rsi14", "atr14", "relativeVolume", "trigger", "stop", "target",
    "riskReward", "quantity", "positionValueInr", "riskBudgetInr"
  ];
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [columns.join(","), ...rows.map((row) => columns.map((column) => escape(row[column])).join(","))].join("\r\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = `nifty-agent-scan-${new Date().toISOString().slice(0, 10)}.csv`;
  anchor.click();
  URL.revokeObjectURL(href);
}

function downloadBacktestCsv(trades: BacktestTrade[]) {
  const columns: Array<keyof BacktestTrade> = [
    "symbol", "name", "entryDate", "exitDate", "entryPrice", "exitPrice",
    "quantity", "grossPnlInr", "costsInr", "netPnlInr", "rMultiple", "holdingDays", "exitReason"
  ];
  const escape = (value: unknown) => {
    const text = value === null || value === undefined ? "" : String(value);
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [columns.join(","), ...trades.map((trade) => columns.map((column) => escape(trade[column])).join(","))].join("\r\n");
  const href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "nifty-backtest-trades-" + new Date().toISOString().slice(0, 10) + ".csv";
  anchor.click();
  URL.revokeObjectURL(href);
}

function downloadBacktestSnapshot(snapshot: BacktestDataSnapshot) {
  const serialized = JSON.stringify(snapshot, null, 2);
  const href = URL.createObjectURL(new Blob([serialized], { type: "application/json;charset=utf-8;" }));
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = "nifty-backtest-input-" + snapshot.snapshotId + ".json";
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(href), 1_000);
}

function ActionPill({ action }: { action: ScanAction }) {
  return <span className={`action-pill action-${action.toLowerCase().replaceAll("_", "-")}`}>{actionLabel[action]}</span>;
}

function App() {
  const [activePage, setActivePage] = useState<Page>(readPageFromLocation);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "dark";
    try {
      return window.localStorage.getItem("nifty-agent-theme-v2") === "light" ? "light" : "dark";
    } catch {
      return "dark";
    }
  });
  const [researchSymbol, setResearchSymbol] = useState("RELIANCE");
  const [data, setData] = useState<ScanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [chartSymbol, setChartSymbol] = useState("^NSEI");
  const [capital, setCapital] = useState("100000");
  const [risk, setRisk] = useState("1000");
  const [backtestYears, setBacktestYears] = useState("5");
  const [backtestCostBps, setBacktestCostBps] = useState("15");
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestData, setBacktestData] = useState<BacktestResponse | null>(null);
  const [archiveBacktestInputs, setArchiveBacktestInputs] = useState(false);
  const [backtestSnapshotMessage, setBacktestSnapshotMessage] = useState<string | null>(null);
  const [storedBacktestSnapshots, setStoredBacktestSnapshots] = useState<BacktestSnapshotSummary[]>([]);
  const snapshotImportRef = useRef<HTMLInputElement | null>(null);
  const [opportunityData, setOpportunityData] = useState<OpportunityScanResponse | null>(null);
  const [opportunityLoading, setOpportunityLoading] = useState(false);
  const [opportunityError, setOpportunityError] = useState<string | null>(null);
  const [marketUniverse, setMarketUniverse] = useState("all");
  const [strategySelection, setStrategySelection] = useState("all");
  const [directionSelection, setDirectionSelection] = useState("both");
  const [scannerTimeframe, setScannerTimeframe] = useState("daily");
  const [minimumTradesForRanking, setMinimumTradesForRanking] = useState("30");
  useEffect(() => {
    try {
      window.localStorage.setItem("nifty-agent-theme-v2", theme);
    } catch {
      // Keep the theme toggle usable when browser storage is unavailable.
    }
  }, [theme]);
  useEffect(() => {
    void refreshBacktestArchive();
  }, []);

  const activeQualifiedSignalCount = useMemo(
    () => (opportunityData?.candidates ?? []).filter((candidate) => candidate.currentSignal).length,
    [opportunityData]
  );

  const recommendedCandidates = useMemo(
    () => (opportunityData?.candidates ?? [])
      .filter((candidate) =>
        candidate.currentSignal &&
        (candidate.validation.expectancyR ?? -Infinity) > 0 &&
        candidate.validation.profitFactor !== null &&
        candidate.validation.profitFactor >= 1
      )
      .slice(0, 5),
    [opportunityData]
  );

  const scannerReadiness = useMemo(() => {
    const blockers: string[] = [];
    const expectedStrategy = strategySelection as "all" | "trend-following" | "breakout-volume" | "trend-pullback" | "mean-reversion";
    const configMatches = !!opportunityData &&
      opportunityData.config.universe === marketUniverse &&
      opportunityData.config.strategy === expectedStrategy &&
      opportunityData.config.direction === directionSelection &&
      opportunityData.config.timeframe === scannerTimeframe &&
      opportunityData.config.minimumTradesForRanking === Math.max(30, Number(minimumTradesForRanking) || 30) &&
      opportunityData.config.years === (backtestYears === "3" ? 3 : 5) &&
      opportunityData.config.costBpsPerSide === Math.max(0, Math.min(200, Number(backtestCostBps) || 0)) &&
      opportunityData.config.capitalInr === Math.max(1, Number(capital) || 1) &&
      opportunityData.config.riskPerTradeInr === Math.min(Math.max(1, Number(risk) || 1), Math.max(1, Number(capital) || 1) * 0.01);
    if (!opportunityData) {
      blockers.push("Run the opportunity scan to verify historical coverage and evaluate the selected combinations.");
    } else {
      if (!configMatches) blockers.push("Settings changed after the last run; scan again to refresh the rankings.");
      if (opportunityData.coverage.status === "FAIL") {
        blockers.push("No instruments passed the full-window data-coverage gate. Ranking is blocked.");
      }
      if (opportunityData.qualifiedCombinations === 0) {
        blockers.push("No strategy/instrument/direction combination passed the sample-size and accounting gates.");
      }
    }
    return { ready: !!opportunityData && configMatches && opportunityData.coverage.status !== "FAIL" && opportunityData.qualifiedCombinations > 0, blockers };
  }, [opportunityData, marketUniverse, strategySelection, directionSelection, scannerTimeframe, minimumTradesForRanking, backtestYears, backtestCostBps, capital, risk]);

  async function scan(forceRefresh = false) {
    setLoading(true);
    setError(null);
    try {
      const query = new URLSearchParams({ capital, risk });
      if (forceRefresh) query.set("refresh", "1");
      const response = await fetch(`/api/scan?${query.toString()}`, {
        headers: { accept: "application/json" }
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const message = typeof payload === "object" && payload !== null && "error" in payload
          ? String((payload as { error: unknown }).error)
          : "The scan request failed.";
        throw new Error(message);
      }
      setData(payload as ScanResponse);
    } catch (caught) {
      setError(caught instanceof Error
        ? `${caught.message} Ensure the app is running through Vercel Dev or deployed on Vercel.`
        : "Could not connect to the scanner.");
    } finally {
      setLoading(false);
    }
  }

  async function runOpportunityScan() {
    setOpportunityLoading(true);
    setOpportunityError(null);
    try {
      const query = new URLSearchParams({
        years: backtestYears === "3" ? "3" : "5",
        capital: String(Math.max(1, Number(capital) || 100000)),
        risk: String(Math.max(1, Number(risk) || 1000)),
        costBps: String(Math.max(0, Math.min(200, Number(backtestCostBps) || 0))),
        minTrades: String(Math.max(30, Math.min(500, Number(minimumTradesForRanking) || 30))),
        universe: marketUniverse,
        strategy: strategySelection,
        direction: directionSelection,
        timeframe: scannerTimeframe
      });
      const response = await fetch("/api/opportunities?" + query.toString(), {
        headers: { accept: "application/json" }
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const body = typeof payload === "object" && payload !== null ? payload as Record<string, unknown> : {};
        throw new Error(typeof body.error === "string" ? body.error : "The opportunity scan failed.");
      }
      setOpportunityData(payload as OpportunityScanResponse);
    } catch (caught) {
      setOpportunityError(caught instanceof Error ? caught.message : "Could not connect to the opportunity scanner.");
    } finally {
      setOpportunityLoading(false);
    }
  }

  async function runBacktest() {
    setBacktestLoading(true);
    setBacktestError(null);
    try {
      const query = new URLSearchParams({
        years: backtestYears === "3" ? "3" : "5",
        capital,
        risk,
        costBps: String(backtestCostBps.trim() !== "" && Number.isFinite(Number(backtestCostBps)) ? Math.max(0, Math.min(200, Number(backtestCostBps))) : 15)
      });
      if (archiveBacktestInputs) query.set("includeSnapshot", "1");
      const response = await fetch("/api/backtest?" + query.toString(), {
        headers: { accept: "application/json" }
      });
      const payload: unknown = await response.json();
      if (!response.ok) {
        const body = typeof payload === "object" && payload !== null ? payload as Record<string, unknown> : {};
        const message = typeof body.error === "string" ? body.error : "The backtest request failed.";
        const detail = typeof body.detail === "string" ? body.detail : "";
        throw new Error(detail ? message + " " + detail : message);
      }
      const backtestResult = payload as BacktestResponse;
      setBacktestData(backtestResult);
      setBacktestSnapshotMessage(null);
      if (backtestResult.dataSnapshot) {
        try {
          const receipt = await saveBacktestSnapshot(backtestResult.dataSnapshot);
          setBacktestSnapshotMessage(
            "Snapshot saved locally in this browser · " +
            receipt.retainedCount + " retained · " +
            (receipt.retainedBytes / (1024 * 1024)).toFixed(1) + " MB archived."
          );
          await refreshBacktestArchive();
        } catch (snapshotError) {
          const detail = snapshotError instanceof Error ? snapshotError.message : "Browser storage is unavailable.";
          setBacktestSnapshotMessage("Local archive not saved: " + detail + " Download the snapshot JSON to keep a copy.");
        }
      } else if (archiveBacktestInputs) {
        setBacktestSnapshotMessage("No input snapshot was returned. Re-run the backtest or export the result separately.");
      }
    } catch (caught) {
      setBacktestError(caught instanceof Error ? caught.message : "Could not connect to the backtest service.");
    } finally {
      setBacktestLoading(false);
    }
  }

  async function refreshBacktestArchive() {
    try {
      setStoredBacktestSnapshots(await listBacktestSnapshots());
    } catch {
      setStoredBacktestSnapshots([]);
    }
  }

  async function exportStoredBacktestSnapshot(snapshotId: string) {
    try {
      const snapshot = await loadBacktestSnapshot(snapshotId);
      if (!snapshot) throw new Error("This snapshot is no longer available in this browser.");
      downloadBacktestSnapshot(snapshot);
      setBacktestSnapshotMessage("Exported " + snapshotId + " from the local browser archive.");
    } catch (caught) {
      setBacktestSnapshotMessage(caught instanceof Error ? caught.message : "Could not export the saved snapshot.");
    }
  }

  async function replayStoredBacktestSnapshot(snapshotId: string) {
    setBacktestLoading(true);
    setBacktestError(null);
    setBacktestSnapshotMessage(null);
    try {
      const snapshot = await loadBacktestSnapshot(snapshotId);
      if (!snapshot) throw new Error("This snapshot is no longer available in this browser.");
      const replayed = await requestSnapshotReplay(snapshot);
      setBacktestData({ ...replayed, dataSnapshot: snapshot });
      setBacktestSnapshotMessage(
        "Snapshot replayed · SHA-256 checksum matched · " +
        snapshot.candleCount.toLocaleString("en-IN") +
        " archived candles · no market-data provider fetch."
      );
    } catch (caught) {
      setBacktestError(caught instanceof Error ? caught.message : "Could not replay the archived snapshot.");
    } finally {
      setBacktestLoading(false);
    }
  }

  async function requestSnapshotReplay(snapshot: BacktestDataSnapshot): Promise<BacktestResponse> {
    const response = await fetch("/api/backtest-replay", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ snapshot })
    });
    const payload: unknown = await response.json();
    if (!response.ok) {
      const body = typeof payload === "object" && payload !== null ? payload as Record<string, unknown> : {};
      const detail = typeof body.detail === "string" ? body.detail : "The snapshot replay request failed.";
      throw new Error(detail);
    }
    return payload as BacktestResponse;
  }

  async function importBacktestSnapshot(event: ChangeEvent<HTMLInputElement>) {
    const inputElement = event.currentTarget;
    const file = inputElement.files?.[0];
    if (!file) return;
    setBacktestLoading(true);
    setBacktestError(null);
    setBacktestSnapshotMessage(null);
    try {
      if (file.size > 4 * 1024 * 1024) {
        throw new Error("Snapshot import is limited to 4 MB per JSON file in this version.");
      }
      const parsed: unknown = JSON.parse(await file.text());
      if (typeof parsed !== "object" || parsed === null) {
        throw new Error("The selected JSON file does not contain a snapshot object.");
      }
      const snapshot = parsed as BacktestDataSnapshot;
      const replayed = await requestSnapshotReplay(snapshot);
      setBacktestData({ ...replayed, dataSnapshot: snapshot });
      let archiveMessage = "The exported snapshot passed replay validation.";
      try {
        const receipt = await saveBacktestSnapshot(snapshot);
        await refreshBacktestArchive();
        archiveMessage += " Saved locally · " + receipt.retainedCount + " retained.";
      } catch (storageError) {
        archiveMessage += " Browser archive save failed: " +
          (storageError instanceof Error ? storageError.message : "storage unavailable") +
          ". The current replay is still available; keep your JSON file as backup.";
      }
      setBacktestSnapshotMessage(archiveMessage);
    } catch (caught) {
      setBacktestError(caught instanceof Error ? caught.message : "Could not import the selected snapshot.");
    } finally {
      inputElement.value = "";
      setBacktestLoading(false);
    }
  }

  const backtestPlot = useMemo(() => {
    const curve = backtestData?.equityCurve ?? [];
    if (curve.length < 2 || !backtestData) return null;
    const stride = Math.max(1, Math.ceil(curve.length / 120));
    const sampled = curve.filter((_, index) => index === 0 || index === curve.length - 1 || index % stride === 0);
    const values = sampled.map((point) => point.equityInr).concat([backtestData.capitalInr]);
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    const span = Math.max(1, maximum - minimum);
    const line = sampled.map((point, index) => {
      const x = (index / Math.max(1, sampled.length - 1)) * 720;
      const y = 142 - ((point.equityInr - minimum) / span) * 124;
      return x.toFixed(1) + "," + y.toFixed(1);
    }).join(" ");
    const baselineY = 142 - ((backtestData.capitalInr - minimum) / span) * 124;
    return { line, minimum, maximum, baselineY };
  }, [backtestData]);

  const recentBacktestTrades = useMemo(
    () => backtestData ? [...backtestData.trades].slice(-15).reverse() : [],
    [backtestData]
  );

  useEffect(() => {
    if (activePage === "overview" || activePage === "scanner") void scan(false);
    // Server-side cache helps avoid repeated market-data requests on navigation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activePage]);

  useEffect(() => {
    const handlePopState = () => setActivePage(readPageFromLocation());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void listBacktestSnapshots()
      .then((snapshots) => {
        if (!cancelled) setStoredBacktestSnapshots(snapshots);
      })
      .catch(() => {
        if (!cancelled) setStoredBacktestSnapshots([]);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function navigate(page: Page) {
    setMobileMenuOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("view", page);
    window.history.pushState({}, "", url);
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  function openResearchSymbol(symbol: string) {
    setResearchSymbol(symbol.trim().toUpperCase().replace(/\.NS$/, ""));
    navigate("research");
  }

  function openChart(symbol: string) {
    setChartSymbol(symbol);
    navigate("charts");
  }

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return (data?.results ?? [])
      .filter((row) => filter === "ALL" || row.action === filter)
      .filter((row) => !needle || row.symbol.toLowerCase().includes(needle) || row.name.toLowerCase().includes(needle))
      .sort((a, b) => actionOrder[a.action] - actionOrder[b.action] || (b.relativeVolume ?? -1) - (a.relativeVolume ?? -1));
  }, [data, filter, search]);

  const triggeredCount = data?.results.filter((row) => row.action === "TRIGGERED").length ?? 0;
  const watchCount = data?.results.filter((row) => row.action === "WATCH").length ?? 0;
  const errorCount = data?.results.filter((row) => row.action === "ERROR").length ?? 0;
  const riskCapHit = data !== null && data.params.effectiveRiskInr < data.params.requestedRiskInr;

  return (
    <main className={`app-shell theme-${theme}`} data-page={activePage}>
      <header className="topbar">
        <button className="brand brand-button" type="button" onClick={() => navigate("overview")} aria-label="Nifty Trading Agent home">
          <span className="brand-mark"><span></span><span></span><span></span></span>
          <span><strong>NIFTY</strong><small>TRADING SYSTEM</small></span>
        </button>
        <div className="topbar-right">
          <span className="system-mode-dot" aria-hidden="true"></span>
          <span>BACKTEST-FIRST TRADING</span>
          <span className="topbar-divider"></span>
          <span className="topbar-muted">NSE · SIMULATION ONLY</span>
          <button
            className="theme-toggle"
            type="button"
            onClick={() => setTheme((current) => current === "light" ? "dark" : "light")}
            aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
            aria-pressed={theme === "dark"}
            title={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
          >
            <span aria-hidden="true">{theme === "light" ? "☾" : "☀"}</span>
            <span>{theme === "light" ? "Dark mode" : "Light mode"}</span>
          </button>
          <button
            className="mobile-menu-toggle"
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            aria-controls="nifty-mobile-navigation"
            title="Open menu"
          >
            <span aria-hidden="true">☰</span>
          </button>
        </div>
      </header>
      <nav className="terminal-nav" aria-label="Main navigation">
        {PAGE_OPTIONS.map((page) => <button key={page.id} type="button"
          className={(activePage === page.id ? "active " : "") + (page.id === "research" || page.id === "institutional" ? "terminal-nav-investor" : "")}
          aria-current={activePage === page.id ? "page" : undefined}
          onClick={() => navigate(page.id)}>{page.label}</button>)}
      </nav>

      {mobileMenuOpen && <div className="mobile-nav-overlay" onClick={() => setMobileMenuOpen(false)}>
        <aside
          id="nifty-mobile-navigation"
          className="mobile-nav-drawer"
          role="dialog"
          aria-modal="true"
          aria-label="Nifty navigation"
          onClick={(event) => event.stopPropagation()}
        >
          <div className="drawer-head">
            <div className="drawer-brand-mark" aria-hidden="true"><span></span><span></span><span></span></div>
            <div className="drawer-brand-copy"><strong>NIFTY</strong><small>TRADING SYSTEM</small></div>
            <button className="drawer-close" type="button" onClick={() => setMobileMenuOpen(false)} aria-label="Close navigation">×</button>
          </div>
          <div className="drawer-market-pill"><span></span> INDIA MARKETS <b>BACKTEST FIRST</b></div>

          <div className="drawer-section-label">WORKSPACE</div>
          {PAGE_OPTIONS.filter((page) => page.id === "overview").map((page) => <button
            key={page.id}
            type="button"
            className={"drawer-nav-item " + (activePage === page.id ? "active" : "")}
            aria-current={activePage === page.id ? "page" : undefined}
            onClick={() => { navigate(page.id); setMobileMenuOpen(false); }}
          ><span className="drawer-nav-icon" aria-hidden="true">▦</span><span>{page.label}</span><span className="drawer-nav-chevron">›</span></button>)}

          <div className="drawer-section-label">RESEARCH</div>
          {PAGE_OPTIONS.filter((page) => page.id === "research" || page.id === "institutional").map((page) => <button
            key={page.id}
            type="button"
            className={"drawer-nav-item " + (activePage === page.id ? "active" : "")}
            aria-current={activePage === page.id ? "page" : undefined}
            onClick={() => { navigate(page.id); setMobileMenuOpen(false); }}
          ><span className="drawer-nav-icon" aria-hidden="true">{page.id === "research" ? "⌕" : "▤"}</span><span>{page.label}</span>{activePage === page.id && <span className="drawer-nav-chevron">›</span>}</button>)}

          <div className="drawer-section-label">TOOLS</div>
          {PAGE_OPTIONS.filter((page) => ["charts", "options", "scanner", "strategy", "backtest", "data"].includes(page.id)).map((page) => <button
            key={page.id}
            type="button"
            className={"drawer-nav-item " + (activePage === page.id ? "active" : "")}
            aria-current={activePage === page.id ? "page" : undefined}
            onClick={() => { navigate(page.id); setMobileMenuOpen(false); }}
          ><span className="drawer-nav-icon" aria-hidden="true">{page.id === "charts" ? "↗" : page.id === "options" ? "◇" : page.id === "scanner" ? "⌁" : page.id === "strategy" ? "⚙" : page.id === "backtest" ? "▥" : "⇧"}</span><span>{page.label}</span>{activePage === page.id && <span className="drawer-nav-chevron">›</span>}</button>)}

          <div className="drawer-evidence-card">
            <span className="drawer-shield" aria-hidden="true">✓</span>
            <div><strong>Safety first</strong><small>Research mode · broker orders disabled</small></div>
            <span className="drawer-evidence-dot"></span>
          </div>
          <p className="drawer-footnote">Verify prices, filings and final terms against official sources before acting.</p>
        </aside>
      </div>}

      {(activePage === "research" || activePage === "institutional") && <LongTermInvestorDesk
        key={activePage + ":" + researchSymbol}
        initialTab={activePage === "institutional" ? "institutional" : "research"}
        initialSymbol={researchSymbol} showTabs={false} onNavigateStock={openResearchSymbol}
      />}

      <div className="quant-lab-content page-content-shell">
      {activePage === "overview" && <div className="page-view page-overview">
      <section className="hero command-hero">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-line"></span> TRADING OPERATIONS / COMMAND CENTER</div>
          <h1>Test the edge.<br /><em>Control the risk.</em></h1>
          <p>A research-first trading system for Indian markets. Build strategies, validate them on historical data, then prove them in paper trading before any live-trading decision.</p>
          <div className="hero-note"><span className="note-icon">●</span><span>SAFE MODE · No broker orders · Live execution locked</span></div>
        </div>
        <div className="hero-stamp command-stamp" aria-label="System mode: research only">
          <div className="stamp-ring"><span>SYSTEM MODE</span><b>R&amp;D</b><span>ORDERS OFF</span></div>
          <svg viewBox="0 0 180 58" role="presentation">
            <path d="M3 45 L27 38 L44 42 L61 20 L77 31 L99 9 L119 24 L139 14 L158 18 L177 4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M3 45 L27 38 L44 42 L61 20 L77 31 L99 9 L119 24 L139 14 L158 18 L177 4 L177 58 L3 58 Z" fill="currentColor" opacity=".08"/>
          </svg>
        </div>
      </section>

      <section className="command-center" aria-labelledby="command-center-title">
        <div className="command-center-heading">
          <div><div className="section-kicker">SYSTEM CONTROL / 01</div><h2 id="command-center-title">Trading system status</h2><p>Clear separation between what exists, what is being tested and what is deliberately disabled.</p></div>
          <span className="command-mode-badge"><i></i> RESEARCH ONLY</span>
        </div>
        <div className="command-status-grid">
          <article className="command-status-card"><div className="command-card-top"><span>01 / MARKET DATA</span><b className="status-limited">LIMITED</b></div><strong>Unofficial EOD feed</strong><p>Yahoo Finance history is used for the current daily baseline. It is not exchange-certified; adjustment and completeness remain unverified.</p></article>
          <article className="command-status-card"><div className="command-card-top"><span>02 / STRATEGY ENGINE</span><b className="status-progress">IN DEVELOPMENT</b></div><strong>Rule-based signals</strong><p>Existing daily strategies are available for controlled testing. Cross-market and cross-timeframe validation is incomplete.</p></article>
          <article className="command-status-card"><div className="command-card-top"><span>03 / BACKTEST ENGINE</span><b className="status-progress">IN DEVELOPMENT</b></div><strong>Historical replay</strong><p>Deterministic inputs and local snapshots exist. Realistic fills, slippage, liquidity and portfolio accounting remain open gaps.</p></article>
          <article className="command-status-card"><div className="command-card-top"><span>04 / EXECUTION</span><b className="status-locked">DISABLED</b></div><strong>Paper / live orders off</strong><p>Paper trading is not yet available. Broker order placement and live trading remain intentionally blocked.</p></article>
        </div>
        <div className="command-actions">
          <div><span className="command-actions-label">NEXT VALIDATION STEP</span><strong>Run historical tests before enabling paper execution.</strong></div>
          <div className="command-action-buttons">
            <button type="button" className="scan-button" onClick={() => navigate("backtest")}>Open backtesting <span>↗</span></button>
            <button type="button" className="command-secondary-button" onClick={() => navigate("strategy")}>Strategy lab</button>
            <button type="button" className="command-secondary-button" onClick={() => navigate("scanner")}>Opportunity scanner</button>
          </div>
        </div>
        <div className="command-safety-note"><strong>Hard safety boundary</strong><span>Signals are not orders. No automatic execution, no broker order endpoint and no live-trading authorization are enabled.</span></div>

        <section className="delivery-board" aria-labelledby="delivery-board-title">
          <div className="delivery-board-heading">
            <div>
              <div className="section-kicker">DELIVERY CONTROL / VERIFIED WORK ONLY</div>
              <h2 id="delivery-board-title">Build &amp; validation roadmap</h2>
              <p>Progress is reported by implementation evidence and exit gates — not by visual completion or invented percentages.</p>
            </div>
            <span className="delivery-asof">STATUS · 01 DEC 2026</span>
          </div>
          <div className="delivery-phase-list">
            <article className="delivery-phase">
              <span className="delivery-phase-number">00</span>
              <div className="delivery-phase-main"><div><strong>Specification &amp; safety boundary</strong><span className="delivery-status status-review">IN REVIEW</span></div><p>Backtest-first workflow and operating modes documented. Keep all live order paths disabled.</p></div>
              <span className="delivery-phase-next">NEXT · Review and consolidate stacked development work</span>
            </article>
            <article className="delivery-phase">
              <span className="delivery-phase-number">01</span>
              <div className="delivery-phase-main"><div><strong>Historical data foundation</strong><span className="delivery-status status-testing">IN TEST · GAPS OPEN</span></div><p>Structural checks, NSE scheduled-session calendar, Bhavcopy import and versioned local raw-source archive are implemented on the development branch. The Data workbench now includes a point-in-time membership evidence workflow: dated baseline CSV, manually transcribed ADD/REMOVE ledger, original circular uploads, SHA-256 linking, historical interval reconstruction and local IndexedDB evidence archive. No complete event ledger has been independently accepted; ranking stays blocked. Corporate actions, symbol continuity and removed/delisted price coverage remain open.</p></div>
              <span className="delivery-phase-next">EXIT · Auditable data, session and universe coverage</span>
            </article>
            <article className="delivery-phase">
              <span className="delivery-phase-number">02</span>
              <div className="delivery-phase-main"><div><strong>Research-grade backtest engine</strong><span className="delivery-status status-progress">IN DEVELOPMENT</span></div><p>Daily long-only baseline exists. Stop gaps now fill at the adverse open and target gaps are conservatively credited at the limit, with unit tests; itemized costs, slippage sensitivity, liquidity/partial fills and multi-position portfolio accounting remain incomplete.</p></div>
              <span className="delivery-phase-next">EXIT · Reconciled ledger + realistic execution model</span>
            </article>
            <article className="delivery-phase">
              <span className="delivery-phase-number">03</span>
              <div className="delivery-phase-main"><div><strong>Strategy &amp; regime validation</strong><span className="delivery-status status-progress">IN DEVELOPMENT</span></div><p>Four daily equity strategy families are present. Intraday, swing, positional and validated regime-specific evidence are not complete.</p></div>
              <span className="delivery-phase-next">EXIT · Walk-forward + untouched holdout evidence</span>
            </article>
            <article className="delivery-phase">
              <span className="delivery-phase-number">04</span>
              <div className="delivery-phase-main"><div><strong>Portfolio risk manager</strong><span className="delivery-status status-planned">PLANNED</span></div><p>One risk authority must govern capital, concurrent positions, concentration, drawdown and daily loss across instruments.</p></div>
              <span className="delivery-phase-next">EXIT · Deterministic fail-closed risk tests</span>
            </article>
            <article className="delivery-phase">
              <span className="delivery-phase-number">05</span>
              <div className="delivery-phase-main"><div><strong>Paper trading &amp; operational resilience</strong><span className="delivery-status status-planned">PLANNED</span></div><p>Forward monitoring, simulated fills, persistent state, reconciliation and recovery are not implemented yet.</p></div>
              <span className="delivery-phase-next">EXIT · Rehearsed paper operations and audit trail</span>
            </article>
            <article className="delivery-phase delivery-phase-blocked">
              <span className="delivery-phase-number">06</span>
              <div className="delivery-phase-main"><div><strong>Live readiness &amp; broker execution</strong><span className="delivery-status status-blocked">BLOCKED</span></div><p>No live order adapter or live authorization. Angel One options work is market-data only and must not be mistaken for execution.</p></div>
              <span className="delivery-phase-next">GATE · Separate evidence review + explicit approval</span>
            </article>
          </div>
          <div className="delivery-priority">
            <div><span>01 · NOW</span><strong>Close historical data integrity gaps</strong><small>Session audit, point-in-time constituents, corporate actions and source provenance.</small></div>
            <div><span>02 · NEXT</span><strong>Make backtests execution-realistic</strong><small>Gap/slippage, fees and taxes, liquidity, partial fills and portfolio ledger.</small></div>
            <div><span>03 · AFTER VALIDATION</span><strong>Build central risk, then paper mode</strong><small>No paper execution until the historical acceptance gates pass.</small></div>
          </div>
          <p className="delivery-board-footnote">No numeric completion percentages are shown because the repository does not yet produce defensible feature-level completion measurements. A passing CI run verifies code checks, not market-data quality or strategy profitability.</p>
        </section>
      </section>

      <section className="market-strip" aria-label="Market overview">
        <div className="market-card">
          <div className="metric-label">NIFTY 50 <span className="tiny-tag">INDEX</span></div>
          <div className="metric-value">{data?.market.lastPrice === null || data?.market.lastPrice === undefined ? "—" : fixed(data.market.lastPrice)}</div>
          <div className={`metric-change ${(data?.market.changePct ?? 0) >= 0 ? "positive" : "negative"}`}>{pct(data?.market.changePct ?? null)} <span>last daily candle</span></div>
        </div>
        <div className="market-card">
          <div className="metric-label">MARKET REGIME</div>
          <div className="regime-line"><span className={`regime-dot regime-${(data?.market.regime ?? "UNAVAILABLE").toLowerCase()}`}></span><strong>{regimeLabel[data?.market.regime ?? "UNAVAILABLE"]}</strong></div>
          <div className="metric-foot">50 / 200-day trend filter</div>
        </div>
        <div className="market-card">
          <div className="metric-label">INDIA VIX <span className="tiny-tag">VOLATILITY</span></div>
          <div className="metric-value">{fixed(data?.market.vix ?? null)}</div>
          <div className="metric-foot"><span className={`vix-label vix-${(data?.market.vixLabel ?? "UNAVAILABLE").toLowerCase()}`}>{(data?.market.vixLabel ?? "UNAVAILABLE").replace("_", " ")}</span><span> · indicative context</span></div>
        </div>
        <div className="market-card market-card-last">
          <div className="metric-label">LONG SETUPS TRIGGERED</div>
          <div className="metric-value">{data ? String(triggeredCount).padStart(2, "0") : "—"}<span className="metric-suffix"> / 25</span></div>
          <div className="metric-foot">{watchCount} to watch · {errorCount} data errors</div>
        </div>
      </section>

      </div>}
      {activePage === "charts" && <MarketChart symbol={chartSymbol} onSelectSymbol={setChartSymbol} />}

      {activePage === "scanner" && <>
      <section className="control-panel">
        <div className="control-intro">
          <div className="section-kicker">YOUR RISK SETTINGS</div>
          <h2>Position calculator</h2>
          <p>These limits size a theoretical position; they never submit an order.</p>
        </div>
        <label className="field">
          <span>Trading capital <small>INR</small></span>
          <div className="input-wrap"><span>₹</span><input aria-label="Trading capital in rupees" type="number" min="1" max="100000000" step="10000" value={capital} onChange={(event) => setCapital(event.target.value)} /></div>
        </label>
        <label className="field">
          <span>Risk per trade <small>INR</small></span>
          <div className="input-wrap"><span>₹</span><input aria-label="Requested risk per trade in rupees" type="number" min="1" max="1000000" step="100" value={risk} onChange={(event) => setRisk(event.target.value)} /></div>
          <small className="field-hint">Auto-capped at 1% of capital</small>
        </label>
        <button className="scan-button" onClick={() => void scan(true)} disabled={loading || Number(capital) <= 0 || Number(risk) <= 0}>
          {loading ? <><span className="spinner"></span> Scanning…</> : <><span>↻</span> Scan market</>}
        </button>
      </section>

      {riskCapHit && <div className="inline-warning">Your requested risk exceeds 1% of capital. Position sizes use the capped risk of {inr0.format(data?.params.effectiveRiskInr ?? 0)}.</div>}
      {data?.warnings.map((warning) => <div className="inline-warning" key={warning}>{warning}</div>)}
      {error && <div className="error-banner"><strong>Scanner unavailable</strong><span>{error}</span><button onClick={() => void scan(true)}>Try again</button></div>}

      </>}
      {activePage === "options" && <OptionsDesk />}
      {activePage === "data" && <NseDataImportWorkbench />}

      {activePage === "strategy" && <section id="strategy-lab" className="opportunity-section" aria-labelledby="opportunity-title">
        <div className="backtest-heading">
          <div>
            <div className="section-kicker">MARKET RESEARCH / OPPORTUNITY SCANNER</div>
            <h2 id="opportunity-title">Market Opportunity Scanner</h2>
            <p>Compare fixed daily strategy families using separate training, validation and final-test periods. The final-test results are deliberately not used to sort the leaderboard.</p>
          </div>
          <button className="scan-button" onClick={() => void runOpportunityScan()} disabled={opportunityLoading || Number(capital) <= 0 || Number(risk) <= 0}>
            {opportunityLoading ? <><span className="spinner"></span> Auditing &amp; ranking…</> : <><span>↗</span> Run opportunity scan</>}
          </button>
        </div>
        <div className="opportunity-controls">
          <label className="field">
            <span>Market universe</span>
            <PremiumSelect
              value={marketUniverse}
              onChange={setMarketUniverse}
              ariaLabel="Market universe"
              options={[
                { value: "all", label: "All supported instruments", hint: "Stocks + supported broad/sector indices" },
                { value: "stocks", label: "Current NSE stock universe", hint: "Registered stock list" },
                { value: "indices", label: "Broad / sector indices", hint: "Broad market + sector index price history" },
                { value: "futures", label: "Index futures", hint: "Expiry / roll data pending", disabled: true },
                { value: "options", label: "Options", hint: "Historical premium data pending", disabled: true }
              ]}
            />
          </label>
          <label className="field">
            <span>Strategy</span>
            <PremiumSelect
              value={strategySelection}
              onChange={setStrategySelection}
              ariaLabel="Strategy selection"
              options={[
                { value: "all", label: "All validated strategies", hint: "Compare all four fixed rule sets" },
                { value: "trend-following", label: "Trend following" },
                { value: "breakout-volume", label: "Breakout + volume" },
                { value: "trend-pullback", label: "Trend pullback" },
                { value: "mean-reversion", label: "Mean reversion" }
              ]}
            />
          </label>
          <label className="field">
            <span>Direction</span>
            <PremiumSelect
              value={directionSelection}
              onChange={setDirectionSelection}
              ariaLabel="Trade direction"
              options={[
                { value: "both", label: "Both long and short", hint: "Short results are theoretical" },
                { value: "long", label: "Long only" },
                { value: "short", label: "Short only", hint: "Not execution-ready" }
              ]}
            />
          </label>
          <label className="field">
            <span>Timeframe</span>
            <PremiumSelect
              value={scannerTimeframe}
              onChange={setScannerTimeframe}
              ariaLabel="Scanner timeframe"
              options={[
                { value: "daily", label: "Daily", hint: "Completed daily candles" },
                { value: "15m", label: "15 minutes", hint: "Data adapter pending", disabled: true },
                { value: "5m", label: "5 minutes", hint: "Data adapter pending", disabled: true }
              ]}
            />
          </label>
          <label className="field">
            <span>Minimum closed trades <small>FOR RANKING</small></span>
            <input className="backtest-number" type="number" min="30" max="500" step="5" value={minimumTradesForRanking} onChange={(event) => setMinimumTradesForRanking(String(Math.max(30, Math.min(500, Number(event.target.value) || 30))))} aria-label="Minimum completed trades for ranking" />
          </label>
        </div>
        <div className={`opportunity-readiness ${scannerReadiness.ready ? "opportunity-ready" : "opportunity-blocked"}`}>
          <div>
            <span className={`gate-state ${scannerReadiness.ready ? "gate-open" : "gate-blocked"}`}>{scannerReadiness.ready ? "RESEARCH CANDIDATES QUALIFIED" : "RANKING GATE ACTIVE"}</span>
            <h3>{scannerReadiness.ready ? "Qualified research candidates are available" : "Evidence gates are active"}</h3>
            <p>Defaults: all supported instruments · all validated strategies · both directions · daily · at least {Math.max(30, Number(minimumTradesForRanking) || 30)} training trades. Ranking uses validation expectancy; the final test is displayed separately and never used to sort.</p>
            {opportunityData && <p className="coverage-summary">Data coverage: {opportunityData.coverage.status} · {opportunityData.coverage.symbolsWithFullWindow}/{opportunityData.coverage.symbolsRequested} instruments have full-window history · {opportunityData.evaluatedCombinations} combinations evaluated · {opportunityData.qualifiedCombinations} passed all gates.</p>}
          </div>
          <div className="opportunity-blockers">
            <strong>{scannerReadiness.ready ? "Research cautions" : "Current blockers"}</strong>
            {scannerReadiness.blockers.length > 0
              ? <ul>{scannerReadiness.blockers.map((reason) => <li key={reason}>{reason}</li>)}</ul>
              : <ul><li>Short results are hypothetical price-direction simulations, not execution-ready short trades.</li><li>Each candidate is an independent single-instrument simulation, not a combined portfolio.</li></ul>}
          </div>
        </div>
        {opportunityLoading && <div className="backtest-progress"><span className="spinner"></span> Fetching up to five years of daily history, checking data coverage and testing fixed rule sets…</div>}
        {opportunityError && <div className="error-banner"><strong>Opportunity scan unavailable</strong><span>{opportunityError}</span><button onClick={() => void runOpportunityScan()}>Try again</button></div>}
        {opportunityData && <>
          <div className="backtest-period-line">
            <span>REQUESTED PERIOD <strong>{opportunityData.coverage.requestedPeriod.startDate} → {opportunityData.coverage.requestedPeriod.endDate}</strong></span>
            <span>UNIVERSE <strong>{opportunityData.coverage.symbolsWithFullWindow} / {opportunityData.coverage.symbolsRequested} full history</strong></span>
            <span>VALIDATION SPLIT <strong>60% / 20% / 20%</strong></span>
          </div>
          {opportunityData.coverage.notes.map((note) => <div className="inline-warning" key={note}>{note}</div>)}
          {opportunityData.coverage.excludedSymbols.length > 0 && <details className="coverage-details">
            <summary>Excluded symbols / data issues ({opportunityData.coverage.excludedSymbols.length})</summary>
            <ul>{opportunityData.coverage.excludedSymbols.map((item) => <li key={item.symbol}><strong>{item.symbol}</strong>: {item.reason}</li>)}</ul>
          </details>}
          <section className="recommended-section" aria-labelledby="recommended-title">
            <div className="recommended-heading">
              <div>
                <div className="section-kicker">SHORTLIST / CURRENT SETUP + VALIDATION</div>
                <h3 id="recommended-title">{opportunityData.config.universe === "indices" ? "Recommended setups to review" : "Exploratory setups to review"}</h3>
                <p>{opportunityData.config.universe === "indices"
                  ? "Separate from the full ranking. A candidate appears only with an active daily signal, positive validation expectancy and validation profit factor of at least 1.0. Candidates stay in validation-rank order; the final-test result is shown but does not decide which setups appear."
                  : "Signal-filtered research only. The fixed current stock list is being applied retrospectively, so historical constituent and delisted-stock coverage is incomplete. The order is exploratory, not ranking-grade, and must not be interpreted as a validated strategy shortlist."}</p>
              </div>
              <span className="recommended-count">{recommendedCandidates.length} / 5</span>
            </div>
            {recommendedCandidates.length > 0
              ? <div className="recommendation-grid">
                  {recommendedCandidates.map((candidate) => <article className="recommendation-card" key={candidate.symbol + candidate.strategy + candidate.direction}>
                    <div className="recommendation-card-top">
                      <span className="action-pill action-triggered">{opportunityData.config.universe === "indices" ? "Meets shortlist rules" : "Signal filters · exploratory"}</span>
                      <span className={`recommendation-direction ${candidate.direction === "LONG" ? "direction-long" : "direction-short"}`}>{candidate.direction}</span>
                    </div>
                    <h4>{candidate.symbol.replace(".NS", "")}</h4>
                    <p className="recommendation-company">{candidate.name}</p>
                    <p className="recommendation-strategy">{candidate.strategyName} · Signal {candidate.signalDate}</p>
                    <div className="recommendation-metrics">
                      <span><small>VALIDATION EXPECTANCY</small><strong className="positive">{fixed(candidate.validation.expectancyR, 3)}R</strong></span>
                      <span><small>VALIDATION PF</small><strong>{candidate.validation.profitFactor === null ? "N/A" : fixed(candidate.validation.profitFactor, 2)}</strong></span>
                    </div>
                    <div className="recommendation-levels">
                      <span>Reference close <b>{fixed(candidate.signalClose)}</b></span>
                      <span>Stop reference <b>{fixed(candidate.referenceStop)}</b></span>
                      <span>Target reference <b>{fixed(candidate.referenceTarget)}</b></span>
                    </div>
                    <div className="recommendation-test">Untouched test: {pct(candidate.finalTest.totalReturnPct)} · {candidate.finalTest.tradeCount} trades</div>
                    <p className="recommendation-disclaimer">{(candidate.executionStatus === "SHORT_THEORETICAL_ONLY" ? "Short-side hypothesis only; not execution-ready." : "Research candidate only; not a buy recommendation.") + (opportunityData.config.universe === "indices" ? "" : " Historical universe membership is incomplete; candidate ordering is exploratory.")}</p>
                  </article>)}
                </div>
              : <div className="no-recommendations">
                  <span className="no-recommendations-mark">—</span>
                  <div>
                    <strong>{activeQualifiedSignalCount === 0 ? "No qualified candidate triggered today" : "Current signals did not pass every shortlist rule"}</strong>
                    <p>{activeQualifiedSignalCount === 0
                      ? `The ${opportunityData.qualifiedCombinations} qualified historical candidates did not produce an entry signal on the latest completed daily candle. That is why the shortlist is empty.`
                      : `${activeQualifiedSignalCount} qualified candidate(s) have a current signal, but none also passed positive validation expectancy and a measurable validation profit factor of at least 1.0.`} Keep the shortlist empty rather than forcing a pick.</p>
                  </div>
                </div>}
          </section>
          <div className="opportunity-results-heading">
            <div><strong>{opportunityData.config.universe === "indices" ? "Research candidates" : "Exploratory research candidates"}</strong><span>{opportunityData.config.universe === "indices" ? "Sorted by validation expectancy in R per trade. Final test is for confirmation, not ranking." : "Order is exploratory only; the fixed current stock universe is not historically reconstructed. Final test is for confirmation, not ranking."}</span></div>

          </div>
          <div className="opportunity-mobile-list" aria-label={opportunityData.config.universe === "indices" ? "Research candidates for mobile" : "Exploratory research candidates for mobile"}>
            {opportunityData.candidates.map((candidate) => <article className="opportunity-mobile-card" key={`mobile-${candidate.symbol}-${candidate.strategy}-${candidate.direction}`}>
              <div className="opportunity-mobile-card-head">
                <span className="candidate-rank">#{candidate.rank}</span>
                <div className="opportunity-mobile-stock">
                  <strong>{candidate.symbol.replace(".NS", "")}</strong>
                  <small>{candidate.name}</small>
                </div>
                <span className={`recommendation-direction ${candidate.direction === "LONG" ? "direction-long" : "direction-short"}`}>{candidate.direction}</span>
              </div>
              <div className="opportunity-mobile-strategy">{candidate.strategyName}</div>
              <div className={`opportunity-mobile-signal ${candidate.currentSignal ? "signal-active" : "signal-inactive"}`}>
                <span>{candidate.currentSignal ? "Current daily signal active" : "No current daily signal"}</span>
                <small>{candidate.signalDate}{candidate.currentSignal ? ` · close ${fixed(candidate.signalClose)}` : ""}</small>
              </div>
              <div className="opportunity-mobile-metrics">
                <span><small>VALIDATION EXPECTANCY</small><strong className={(candidate.validation.expectancyR ?? 0) > 0 ? "positive" : "negative"}>{candidate.validation.expectancyR === null ? "N/A" : fixed(candidate.validation.expectancyR, 3) + "R"}</strong></span>
                <span><small>VALIDATION PF</small><strong>{candidate.validation.profitFactor === null ? "N/A" : fixed(candidate.validation.profitFactor, 2)}</strong></span>
                <span><small>VALIDATION RETURN</small><strong className={candidate.validation.totalReturnPct >= 0 ? "positive" : "negative"}>{pct(candidate.validation.totalReturnPct)}</strong></span>
                <span><small>VALIDATION DRAWDOWN</small><strong className="negative">-{fixed(candidate.validation.maxDrawdownPct)}%</strong></span>
              </div>
              <div className="opportunity-mobile-meta">
                <span>Trades <b>{candidate.inSample.tradeCount} / {candidate.validation.tradeCount} / {candidate.finalTest.tradeCount}</b><small>Training / validation / test</small></span>
                <span>Untouched test <b className={candidate.finalTest.totalReturnPct >= 0 ? "positive" : "negative"}>{pct(candidate.finalTest.totalReturnPct)}</b><small>{fixed(candidate.finalTest.expectancyR, 3)}R expectancy</small></span>
              </div>
              <div className="opportunity-mobile-footer">
                {candidate.currentSignal
                  ? <span>Reference stop {fixed(candidate.referenceStop)} · target {fixed(candidate.referenceTarget)}</span>
                  : <span>Not a current entry signal</span>}
                <small>{candidate.executionStatus === "SHORT_THEORETICAL_ONLY" ? "Short-side hypothesis only; not execution-ready." : "Research result only; not a buy recommendation."}</small>
              </div>
            </article>)}
            {opportunityData.candidates.length === 0 && <div className="empty-state">No combinations passed the history, sample-size and accounting gates. This is a valid result; do not lower thresholds just to force a ranking.</div>}
          </div>
          <div className="table-scroll opportunity-table-scroll">
            <table className="opportunity-table">
              <thead><tr><th>RANK</th><th>INSTRUMENT</th><th>STRATEGY</th><th>DIRECTION</th><th>LATEST SETUP</th><th>VALIDATION EXP. R</th><th>VALIDATION PF</th><th>VALIDATION RETURN</th><th>VALIDATION DD</th><th>TRADES TRAIN / VAL / TEST</th><th>FINAL TEST RETURN</th></tr></thead>
              <tbody>
                {opportunityData.candidates.map((candidate) => <tr key={candidate.symbol + candidate.strategy + candidate.direction}>
                  <td className="number-cell">{candidate.rank}</td>
                  <td><div className="stock-cell"><strong>{candidate.symbol.replace(".NS", "")}</strong><small>{candidate.name}</small></div></td>
                  <td>{candidate.strategyName}</td>
                  <td><span className={`action-pill ${candidate.direction === "LONG" ? "action-triggered" : "action-watch"}`}>{candidate.direction}</span><small className="execution-caveat">{candidate.executionStatus === "SHORT_THEORETICAL_ONLY" ? "Theoretical only" : "Research only"}</small></td>
                  <td>{candidate.currentSignal ? <><span className="action-pill action-triggered">Setup</span><small className="execution-caveat">{candidate.signalDate}<br/>Close {fixed(candidate.signalClose)} · Stop {fixed(candidate.referenceStop)} · Target {fixed(candidate.referenceTarget)}</small></> : <span className="muted-cell">No latest trigger</span>}</td>
                  <td className={`number-cell ${(candidate.validation.expectancyR ?? 0) >= 0 ? "positive" : "negative"}`}>{candidate.validation.expectancyR === null ? "—" : fixed(candidate.validation.expectancyR, 3)}R</td>
                  <td className="number-cell">{candidate.validation.profitFactor === null ? "N/A" : fixed(candidate.validation.profitFactor, 2)}</td>
                  <td className={`number-cell ${candidate.validation.totalReturnPct >= 0 ? "positive" : "negative"}`}>{pct(candidate.validation.totalReturnPct)}</td>
                  <td className="number-cell negative">-{fixed(candidate.validation.maxDrawdownPct)}%</td>
                  <td className="number-cell">{candidate.inSample.tradeCount} / {candidate.validation.tradeCount} / {candidate.finalTest.tradeCount}</td>
                  <td className={`number-cell ${candidate.finalTest.totalReturnPct >= 0 ? "positive" : "negative"}`}>{pct(candidate.finalTest.totalReturnPct)}<small className="execution-caveat">{fixed(candidate.finalTest.expectancyR, 3)}R expectancy</small></td>
                </tr>)}
                {opportunityData.candidates.length === 0 && <tr><td colSpan={11} className="empty-state">No combinations passed full-history, minimum trade-count, accounting and validation gates. This is a valid outcome; do not lower thresholds solely to force a leaderboard.</td></tr>}
              </tbody>
            </table>
          </div>
          <div className="backtest-assumptions"><strong>Research and execution limitations</strong><p>{opportunityData.limitations.join(" ")}</p></div>
        </>}
      </section>}
      {activePage === "scanner" && <section id="setup-watchlist" className="results-section">
        <div className="results-heading">
          <div>
            <div className="section-kicker">SCANNER OUTPUT / 02</div>
            <h2>Setup watchlist <span className="heading-count">{data ? data.results.length : 25}</span></h2>
          </div>
          <div className="results-actions">
            <div className="search-wrap"><span>⌕</span><input aria-label="Search ticker or company" placeholder="Find a stock…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            <button className="export-button" disabled={!rows.length} onClick={() => downloadCsv(rows)}><span>↓</span> Export CSV</button>
          </div>
        </div>

        <div className="filter-row" role="tablist" aria-label="Filter scanner results">
          {(["ALL", "TRIGGERED", "WATCH", "AVOID"] as Filter[]).map((item) => (
            <button key={item} role="tab" aria-selected={filter === item} className={`filter-tab ${filter === item ? "selected" : ""}`} onClick={() => setFilter(item)}>
              {item === "ALL" ? "All stocks" : item === "TRIGGERED" ? "Triggered" : item === "WATCH" ? "Watch" : "Avoid"}
              <span>{item === "ALL" ? (data?.results.length ?? 25) : data?.results.filter((row) => row.action === item).length ?? 0}</span>
            </button>
          ))}
          {data && <span className="last-updated">Updated {new Date(data.generatedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{data.cached ? " · cached" : ""}</span>}
        </div>

        <div className="watchlist-mobile-list" aria-label="Stock watchlist for mobile">
          {!loading && rows.map((row) => <article className="watchlist-mobile-card" key={`mobile-${row.symbol}`}>
            <div className="watchlist-mobile-card-head">
              <div className="stock-cell"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small></div>
              <ActionPill action={row.action} /><button type="button" className="watch-chart-open" onClick={() => openChart(row.symbol)}>Chart ↗</button>
            </div>
            <p className="watchlist-mobile-reason">{row.reason}</p>
            <div className="watchlist-mobile-price">
              <span><small>LAST PRICE</small><strong>{fixed(row.lastPrice)}</strong></span>
              <span><small>DAY CHANGE</small><strong className={(row.changePct ?? 0) >= 0 ? "positive" : "negative"}>{pct(row.changePct)}</strong></span>
            </div>
            <div className="watchlist-mobile-metrics">
              <span><small>RSI 14</small><b>{fixed(row.rsi14, 1)}</b></span>
              <span><small>REL. VOL</small><b>{row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume, 2)}×`}</b></span>
              <span><small>TRIGGER</small><b>{fixed(row.trigger)}</b></span>
              <span><small>STOP</small><b>{fixed(row.stop)}</b></span>
              <span><small>TARGET</small><b>{fixed(row.target)}</b></span>
              <span><small>QTY*</small><b>{row.quantity ? integer.format(row.quantity) : "—"}</b></span>
            </div>
          </article>)}
          {loading && !data && <div className="empty-state">Loading today's watchlist…</div>}
          {!loading && rows.length === 0 && <div className="empty-state">{data ? "No stocks match this filter." : "Preparing scanner…"}</div>}
        </div>
        <div className="table-scroll watchlist-table-scroll">
          <table>
            <thead><tr>
              <th>STOCK</th><th>STATUS / REASON</th><th>LAST PRICE</th><th>DAY %</th><th>RSI (14)</th><th>REL. VOL</th><th>TRIGGER</th><th>STOP</th><th>TARGET</th><th>QTY*</th>
            </tr></thead>
            <tbody>
              {loading && !data && Array.from({ length: 7 }, (_, index) => <tr key={index} className="skeleton-row"><td colSpan={10}><span></span></td></tr>)}
              {!loading && rows.map((row) => (
                <tr key={row.symbol}>
                  <td><div className="stock-cell"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small><button type="button" className="watch-chart-open" onClick={() => openChart(row.symbol)}>Open chart ↗</button></div></td>
                  <td className="reason-cell"><ActionPill action={row.action} /><small title={row.reason}>{row.reason}</small></td>
                  <td className="number-cell">{fixed(row.lastPrice)}</td>
                  <td className={`number-cell ${(row.changePct ?? 0) >= 0 ? "positive" : "negative"}`}>{pct(row.changePct)}</td>
                  <td className="number-cell">{fixed(row.rsi14, 1)}</td>
                  <td className="number-cell">{row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume, 2)}×`}</td>
                  <td className="number-cell">{fixed(row.trigger)}</td>
                  <td className="number-cell risk-cell">{fixed(row.stop)}</td>
                  <td className="number-cell target-cell">{fixed(row.target)}</td>
                  <td className="number-cell qty-cell">{row.quantity ? integer.format(row.quantity) : "—"}</td>
                </tr>
              ))}
              {(!loading && rows.length === 0) && <tr><td colSpan={10} className="empty-state">{data ? "No stocks match this filter." : "Preparing scanner…"}{!data && <small>Loading the latest daily candles and technical indicators.</small>}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="table-foot"><span>* Theoretical quantity only, capped at {data?.params.maxPositionPct ?? 10}% of capital and {data?.params.maxRiskPct ?? 1}% risk per trade.</span><span>{data?.dataSource ?? "Awaiting market data"}</span></div>
      </section>}
      {activePage === "backtest" && <section id="backtest-lab" className="backtest-section" aria-labelledby="backtest-title">
        <div className="backtest-heading">
          <div>
            <div className="section-kicker">STRATEGY VALIDATION / 03</div>
            <h2 id="backtest-title">Historical backtest</h2>
            <p>Replay completed daily candles, include estimated costs, and compare the rule set with Nifty 50. This is a simulation, not a forecast.</p>
          </div>
          {backtestData && <div className="backtest-export-actions">
            {backtestData.dataSnapshot && <button className="export-button" onClick={() => downloadBacktestSnapshot(backtestData.dataSnapshot!)}>↓ Export input snapshot JSON</button>}
            <button className="export-button" onClick={() => downloadBacktestCsv(backtestData.trades)} disabled={backtestData.trades.length === 0}>↓ Export trades CSV</button>
          </div>}
        </div>

        <div className="backtest-controls">
          <label className="field">
            <span>Historical period</span>
            <PremiumSelect
              value={backtestYears}
              onChange={setBacktestYears}
              ariaLabel="Backtest historical period"
              options={[
                { value: "3", label: "Last 3 years", hint: "Shorter test window" },
                { value: "5", label: "Last 5 years", hint: "Longer historical window" }
              ]}
            />
          </label>
          <label className="field">
            <span>All-in estimated cost per side <small>BPS</small></span>
            <input className="backtest-number" type="number" min="0" max="200" step="5" value={backtestCostBps} onChange={(event) => setBacktestCostBps(event.target.value)} aria-label="Estimated trading cost per side in basis points" />
          </label>
          <div className="backtest-capital">
            <span>Risk settings</span>
            <strong>{inr0.format(Number(capital) || 0)} capital · {inr0.format(Math.min(Number(risk) || 0, (Number(capital) || 0) * 0.01))} risk/trade</strong>
          </div>
          <label className="backtest-snapshot-option">
            <input type="checkbox" checked={archiveBacktestInputs} onChange={(event) => setArchiveBacktestInputs(event.target.checked)} />
            <span><strong>Archive exact candle inputs</strong><small>Opt-in browser-only storage · latest 10 snapshots · 64 MB total</small></span>
          </label>
          <button className="scan-button backtest-run-button" onClick={() => void runBacktest()} disabled={backtestLoading || Number(capital) <= 0 || Number(risk) <= 0}>
            {backtestLoading ? <><span className="spinner"></span> Running test…</> : <><span>↗</span> Run backtest</>}
          </button>
        </div>
        <p className="backtest-hint">Historical data requests can take 30–60 seconds. Today's potentially incomplete candle is excluded. Cost is a configurable all-in estimate on each side, not a broker-specific tax calculation.</p>
        {backtestSnapshotMessage && <p className="backtest-snapshot-message" role="status">{backtestSnapshotMessage}</p>}
        {archiveBacktestInputs && <p className="backtest-snapshot-message">Archiving adds all parsed instrument candles to the response. The archive stays in this browser; it is not uploaded to a cloud database. Raw Yahoo response JSON and rows skipped before parsing are not included.</p>}
        <details className="backtest-archive-list">
          <summary>Local archive · {storedBacktestSnapshots.length} saved snapshot(s)</summary>
          <div className="backtest-archive-items">
            {storedBacktestSnapshots.map((snapshot) => <div className="backtest-archive-item" key={snapshot.snapshotId}>
              <span><strong>{snapshot.snapshotId}</strong><small>{new Date(snapshot.createdAt).toLocaleString()} · {snapshot.datasetCount} instruments · {integer.format(snapshot.candleCount)} candles · {(snapshot.byteLength / (1024 * 1024)).toFixed(1)} MB</small></span>
              <div className="backtest-archive-actions">
                <button className="export-button" type="button" disabled={backtestLoading} onClick={() => void replayStoredBacktestSnapshot(snapshot.snapshotId)}>↻ Replay</button>
                <button className="export-button" type="button" onClick={() => void exportStoredBacktestSnapshot(snapshot.snapshotId)}>↓ Export JSON</button>
              </div>
            </div>)}
          </div>
          <div className="backtest-archive-toolbar">
            <label className="export-button backtest-import-button">
              ↑ Import snapshot JSON
              <input
                ref={snapshotImportRef}
                type="file"
                accept=".json,application/json"
                onChange={importBacktestSnapshot}
                disabled={backtestLoading}
              />
            </label>
            <small>Validate and replay a snapshot exported from another browser or device · max 4 MB</small>
          </div>
          {storedBacktestSnapshots.length === 0 && <p className="backtest-archive-empty">No local snapshots yet. Run a backtest with archiving enabled or import a saved JSON file.</p>}
        </details>
        {backtestLoading && <div className="backtest-progress"><span className="spinner"></span> Preparing historical inputs and replaying trades…</div>}
        {backtestError && <div className="error-banner"><strong>Backtest unavailable</strong><span>{backtestError}</span><button onClick={() => void runBacktest()}>Try again</button></div>}
        {backtestData && <>
          <div className="backtest-period-line">
            <span>FULL PERIOD <strong>{backtestData.period.startDate} → {backtestData.period.endDate}</strong></span>
            <span>SYMBOLS LOADED <strong>{backtestData.metrics.loadedSymbols} / 25</strong></span>
            <span>DATA SOURCE <strong>{backtestData.dataSource}</strong></span>
          </div>
          {backtestData.dataQuality && <div className={`data-quality-panel data-quality-${backtestData.dataQuality.status.toLowerCase()}`}>
            <div className="data-quality-main">
              <div className="section-kicker">DATA &amp; ACCOUNTING GATE</div>
              <h3>{backtestData.dataQuality.status === "PASS" ? "Coverage checks passed" : backtestData.dataQuality.status === "LIMITED" ? "Research coverage is limited" : "Backtest validity hold"}</h3>
              <p>Requested {backtestData.assumptions.yearsRequested} years: {backtestData.dataQuality.requestedPeriod.startDate} → {backtestData.dataQuality.requestedPeriod.endDate}. Actual Nifty candles: {backtestData.dataQuality.marketDataPeriod.startDate} → {backtestData.dataQuality.marketDataPeriod.endDate} ({backtestData.dataQuality.marketCoveragePct}% of requested calendar span).</p>
              <div className="data-quality-stats">
                <span><small>INDEX CANDLES</small><strong>{integer.format(backtestData.dataQuality.actualMarketCandles)}</strong></span>
                <span><small>STOCKS LOADED</small><strong>{backtestData.dataQuality.symbolsLoaded} / {backtestData.dataQuality.symbolsRequested}</strong></span>
                <span><small>FULL-WINDOW STOCKS</small><strong>{backtestData.dataQuality.symbolsWithFullWindow}</strong></span>
                <span><small>ACCOUNTING</small><strong className={backtestData.accounting.reconciled ? "positive" : "negative"}>{backtestData.accounting.reconciled ? "Reconciled" : "Mismatch"}</strong></span>
              </div>
              <p className="accounting-line">Trade net P&amp;L {inr0.format(backtestData.accounting.closedTradeNetPnlInr)} · equity-derived P&amp;L {inr0.format(backtestData.accounting.equityDerivedNetPnlInr)} · difference {inr0.format(backtestData.accounting.reconciliationDifferenceInr)} (tolerance {inr0.format(backtestData.accounting.toleranceInr)}).</p>
            </div>
            <div className="ranking-gate">
              <span className={`gate-state ${backtestData.rankingEligibility?.eligible ? "gate-open" : "gate-blocked"}`}>{backtestData.rankingEligibility?.eligible ? "RANKING ELIGIBLE" : "RANKING BLOCKED"}</span>
              <strong>Minimum {backtestData.rankingEligibility?.minimumTrades ?? 30} completed trades</strong>
              <span>{backtestData.rankingEligibility?.completedTrades ?? backtestData.metrics.tradeCount} full-period · {backtestData.rankingEligibility?.outOfSampleTrades ?? backtestData.outOfSample?.metrics.tradeCount ?? 0} holdout</span>
              {backtestData.rankingEligibility && backtestData.rankingEligibility.reasons.length > 0 && <ul>{backtestData.rankingEligibility.reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>}
              {(!backtestData.rankingEligibility || backtestData.rankingEligibility.reasons.length === 0) && <p>Ranking still requires validated strategy and direction coverage; this report covers the existing long breakout model only.</p>}
            </div>
          </div>}
          {backtestData.runMetadata && <div className="backtest-run-integrity">
            <div><small>REPRODUCIBLE RUN ID</small><strong>{backtestData.runMetadata.runId}</strong></div>
            <div><small>SIMULATOR VERSION</small><strong>{backtestData.runMetadata.engineVersion}</strong></div>
            <div><small>DATA VALIDATION</small><strong>{backtestData.runMetadata.dataValidationVersion}</strong></div>
            <div className="backtest-fingerprint"><small>INPUT SHA-256 FINGERPRINT</small><code>{backtestData.runMetadata.inputFingerprint}</code></div>
          </div>}
          {backtestData.dataQuality?.datasets && <details className="backtest-data-details">
            <summary>Inspect all {backtestData.dataQuality.datasets.length} instrument data-quality records</summary>
            <div className="table-scroll">
              <table className="backtest-data-table">
                <thead><tr><th>INSTRUMENT</th><th>SOURCE</th><th>VALID / TOTAL BARS</th><th>SKIPPED PROVIDER ROWS</th><th>MISSING VOLUME</th><th>PRICE ADJUSTMENT</th><th>STATUS</th><th>ISSUES</th></tr></thead>
                <tbody>
                  {backtestData.dataQuality.datasets.map((dataset) => <tr key={dataset.instrumentId}>
                    <td><strong>{dataset.instrumentId}</strong><small>{dataset.exchange} · {dataset.interval}</small></td>
                    <td>{dataset.provider}<small>{dataset.sourceKind}</small></td>
                    <td className="number-cell">{integer.format(dataset.validCandleCount)} / {integer.format(dataset.candleCount)}</td>
                    <td className="number-cell">{integer.format(dataset.providerSkippedRows)}</td>
                    <td className="number-cell">{integer.format(dataset.missingVolumeCount)}</td>
                    <td>{dataset.priceAdjustment}</td>
                    <td><span className={`data-quality-status data-quality-status-${dataset.status.toLowerCase()}`}>{dataset.status}</span></td>
                    <td className="backtest-data-issues">{dataset.issues.length ? dataset.issues.map((issue) => issue.code + ": " + issue.message).join(" · ") : "No structural issues reported"}</td>
                  </tr>)}
                </tbody>
              </table>
            </div>
            <p>These are per-instrument structural checks. They do not prove official-source accuracy, complete exchange-session coverage, correct corporate actions or a survivorship-bias-free universe.</p>
          </details>}
          <div className="backtest-metrics">
            <div className="backtest-metric"><small>NET STRATEGY RETURN</small><strong className={backtestData.metrics.totalReturnPct >= 0 ? "positive" : "negative"}>{fixed(backtestData.metrics.totalReturnPct)}%</strong><span>{inr0.format(backtestData.metrics.netProfitInr)} net P&amp;L</span></div>
            <div className="backtest-metric"><small>NIFTY 50 BENCHMARK</small><strong className={backtestData.metrics.benchmarkReturnPct >= 0 ? "positive" : "negative"}>{fixed(backtestData.metrics.benchmarkReturnPct)}%</strong><span>Buy-and-hold reference, cost-adjusted</span></div>
            <div className="backtest-metric"><small>MAX DRAWDOWN</small><strong className="negative">-{fixed(backtestData.metrics.maxDrawdownPct)}%</strong><span>Peak-to-trough equity decline</span></div>
            <div className="backtest-metric"><small>WIN RATE</small><strong>{fixed(backtestData.metrics.winRatePct)}%</strong><span>{backtestData.metrics.wins} wins · {backtestData.metrics.losses} losses</span></div>
            <div className="backtest-metric"><small>CLOSED TRADES</small><strong>{backtestData.metrics.tradeCount}</strong><span>One position at a time</span></div>
            <div className="backtest-metric"><small>PROFIT FACTOR</small><strong>{backtestData.metrics.profitFactor === null ? "N/A" : fixed(backtestData.metrics.profitFactor)}</strong><span>Winning P&amp;L ÷ losing P&amp;L</span></div>
            <div className="backtest-metric"><small>ANNUALIZED RETURN</small><strong>{backtestData.metrics.cagrPct === null ? "N/A" : fixed(backtestData.metrics.cagrPct) + "%"}</strong><span>Net of modeled costs</span></div>
            <div className="backtest-metric"><small>ESTIMATED TOTAL COSTS</small><strong>{inr0.format(backtestData.metrics.totalCostsInr)}</strong><span>{backtestData.assumptions.costBpsPerSide} bps per side</span></div>
          </div>

          <div className="backtest-chart-block">
            <div className="backtest-chart-title"><div><strong>Simulated equity curve</strong><span>Includes realized P&amp;L, modeled entry/exit costs, and mark-to-market open trades</span></div><div><small>STARTING CAPITAL</small><strong>{inr0.format(backtestData.capitalInr)}</strong></div></div>
            {backtestPlot && <svg className="backtest-chart" viewBox="0 0 720 160" role="img" aria-label="Historical simulated equity curve compared with starting capital" preserveAspectRatio="none">
              <line x1="0" x2="720" y1={backtestPlot.baselineY} y2={backtestPlot.baselineY} stroke="#6e7c88" strokeDasharray="5 5" strokeWidth="1" />
              <polyline points={backtestPlot.line} fill="none" stroke="#a4f4c5" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>}
            <div className="backtest-chart-scale"><span>Low {inr0.format(backtestPlot?.minimum ?? backtestData.capitalInr)}</span><span>High {inr0.format(backtestPlot?.maximum ?? backtestData.capitalInr)}</span></div>
          </div>

          {backtestData.outOfSample && <div className="out-of-sample-panel">
            <div><div className="section-kicker">HOLDOUT CHECK</div><h3>Out-of-sample performance</h3><p>Latest 25% of the available post-warm-up period, evaluated separately from the full-period result.</p><small>{backtestData.outOfSample.period.startDate} → {backtestData.outOfSample.period.endDate}</small></div>
            <div className="out-of-sample-stats">
              <div><small>NET RETURN</small><strong className={backtestData.outOfSample.metrics.totalReturnPct >= 0 ? "positive" : "negative"}>{fixed(backtestData.outOfSample.metrics.totalReturnPct)}%</strong></div>
              <div><small>NIFTY BENCHMARK</small><strong>{fixed(backtestData.outOfSample.metrics.benchmarkReturnPct)}%</strong></div>
              <div><small>MAX DRAWDOWN</small><strong className="negative">-{fixed(backtestData.outOfSample.metrics.maxDrawdownPct)}%</strong></div>
              <div><small>TRADES</small><strong>{backtestData.outOfSample.metrics.tradeCount}</strong></div>
              <div><small>WIN RATE</small><strong>{fixed(backtestData.outOfSample.metrics.winRatePct)}%</strong></div>
              <div><small>PROFIT FACTOR</small><strong>{backtestData.outOfSample.metrics.profitFactor === null ? "N/A" : fixed(backtestData.outOfSample.metrics.profitFactor)}</strong></div>
            </div>
          </div>}

          {backtestData.warnings.length > 0 && <div className="inline-warning backtest-warnings"><strong>Data coverage:</strong> {backtestData.warnings.length} symbol(s) were omitted. Details: {backtestData.warnings.slice(0, 3).join(" · ")}{backtestData.warnings.length > 3 ? " · …" : ""}</div>}

          <div className="backtest-assumptions">
            <strong>Simulation assumptions</strong>
            <p>{backtestData.assumptions.entryRule} {backtestData.assumptions.sameDayStopAndTargetRule} Exit after {backtestData.assumptions.maxHoldingDays} sessions if neither stop nor target is hit. Cost assumption: {backtestData.assumptions.costBpsPerSide} bps per side. Maximum position value: {backtestData.assumptions.maxPositionPct}% of starting capital; risk budget capped at {backtestData.assumptions.maxRiskPct}% per trade.</p>
            <p><strong>Important:</strong> only one position may be open at a time. This is a first-pass research simulation; Yahoo Finance is an unofficial source, and actual fills, corporate actions, charges and slippage may differ. A positive backtest does not guarantee future returns.</p>
          </div>

          <div className="backtest-trades-heading"><div><strong>Recent closed trades</strong><span>Showing up to 15 most recent trades of {backtestData.trades.length}</span></div><button className="export-button" onClick={() => downloadBacktestCsv(backtestData.trades)} disabled={backtestData.trades.length === 0}>↓ Export CSV</button></div>
          <div className="table-scroll backtest-trade-scroll">
            <table className="backtest-trade-table">
              <thead><tr><th>STOCK</th><th>ENTRY DATE</th><th>EXIT DATE</th><th>ENTRY</th><th>EXIT</th><th>QTY</th><th>EXIT REASON</th><th>NET P&amp;L</th><th>R MULTIPLE</th></tr></thead>
              <tbody>
                {recentBacktestTrades.map((trade, index) => <tr key={trade.symbol + trade.entryDate + index}>
                  <td>{trade.symbol.replace(".NS", "")}</td><td>{trade.entryDate}</td><td>{trade.exitDate}</td>
                  <td className="number-cell">{fixed(trade.entryPrice, 2)}</td><td className="number-cell">{fixed(trade.exitPrice, 2)}</td>
                  <td className="number-cell">{integer.format(trade.quantity)}</td><td><span className="action-pill action-watch">{trade.exitReason.replaceAll("_", " ")}</span></td>
                  <td className={"number-cell " + (trade.netPnlInr >= 0 ? "positive" : "negative")}>{inr0.format(trade.netPnlInr)}</td><td className={"number-cell " + (trade.rMultiple >= 0 ? "positive" : "negative")}>{fixed(trade.rMultiple, 2)}R</td>
                </tr>)}
                {backtestData.trades.length === 0 && <tr><td colSpan={9} className="empty-state">No trades met all entry conditions in this period. No trade is a valid result.</td></tr>}
              </tbody>
            </table>
          </div>
        </>}
      </section>}
      {activePage === "scanner" && <section className="rules-grid">
        <div className="rules-heading"><div className="section-kicker">BUILT-IN DISCIPLINE / 04</div><h2>How a trigger is earned</h2><p>No black box. The screening rules are visible and testable.</p></div>
        <div className="rule-card"><span className="rule-number">01</span><div><strong>Trend alignment</strong><p>Close &gt; SMA 20 &gt; SMA 50 &gt; SMA 200.</p></div></div>
        <div className="rule-card"><span className="rule-number">02</span><div><strong>Breakout confirmation</strong><p>Daily close clears the prior 5-session high plus 0.1 × ATR(14), with relative volume at least 1.1×.</p></div></div>
        <div className="rule-card"><span className="rule-number">03</span><div><strong>Market + momentum filter</strong><p>Nifty must be bullish; RSI(14) must be between 50 and 70. A bearish regime blocks new long triggers.</p></div></div>
        <div className="rule-card"><span className="rule-number">04</span><div><strong>Defined risk sizing</strong><p>Stop is 1.5 × ATR below the trigger, target is 2R, risk is capped at 1% and position value at 10% of capital.</p></div></div>
      </section>}
      </div>

      <footer className="footer">
        <div className="footer-brand"><span className="brand-mark"><span></span><span></span><span></span></span><strong>NIFTY TRADING SYSTEM</strong></div>
        <p>For research and educational screening only. Prices may be delayed, incomplete or wrong. Signals are not personalized financial advice or guaranteed outcomes. Confirm data, liquidity, slippage, corporate actions and your own risk limits before trading. No broker connection or automatic order execution is implemented.</p>
        <span className="footer-version">V1.1 · BACKTEST-FIRST</span>
      </footer>
    </main>
  );
}

export default App;

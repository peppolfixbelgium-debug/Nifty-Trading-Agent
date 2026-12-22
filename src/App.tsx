import { PAPER_KEY, decodePaper, type PaperPosition } from "./lib/paper-journal";
import { SNAPSHOT_KEY, canPreserveScan, decodeScanSnapshot, validScanResponse } from "./lib/scan-snapshot";
import SectorOverview from "./components/SectorOverview";
import { lazy, useEffect, useMemo, useRef, useState } from "react";
import LazyView from "./components/LazyView";
import GlobalSearch from "./components/GlobalSearch";
import MarketPulse from "./components/MarketPulse";
import AnimatedNumber from "./components/AnimatedNumber";
import { NOTEBOOK_KEY, decodeNotebook, saveResearchNote, pinDirectoryNote, type ResearchNote } from "./lib/research-notebook";
import { ACTIVITY_KEY, appendActivity, decodeActivity, recordActivity, type Activity } from "./lib/research-activity";
import PremiumSelect from "./components/PremiumSelect";
import MarketChart from "./components/MarketChart";
import HowToUse from "./components/HowToUse";
import DailyWorkflow from "./components/DailyWorkflow";
import PresetScans from "./components/PresetScans";
import AlertCentre from "./components/AlertCentre";
import CustomScanBuilder from "./components/CustomScanBuilder";
import DeliveryContext from "./components/DeliveryContext";
import FreshnessBadge from "./components/FreshnessBadge";
import ResultsCalendar from "./components/ResultsCalendar";
import InstallPrompt from "./components/InstallPrompt";
import { toCsv, downloadCsvFile, csvFilename } from "./lib/csv-export";
import type { BacktestResponse, BacktestTrade } from "./lib/backtest-engine.js";
import type { OpportunityScanResponse } from "./lib/opportunity-types.js";
import type { MarketRegime, ScanAction, ScanResponse, ScanResult } from "./lib/types";

import { summarizeSourceSessions } from "./lib/scan-source-sessions";
import { filterScanResults, scanCoverage, scanFilters, type ScanFilter as Filter } from "./lib/scan-view";
type Page = "guide" | "paper" | "heatmap" | "directory" | "ipo" | "notebook" | "activity" | "overview" | "research" | "institutional" | "charts" | "options" | "scanner" | "strategy" | "backtest";
// Secondary workspaces are code-split so the command centre paints without
// downloading every desk. Loaders are shared with nav prefetching below.
const loadLongTermDesk = () => import("./components/LongTermInvestorDesk");
const loadOptionsDesk = () => import("./components/OptionsDesk");
const loadMarketCatalogue = () => import("./components/MarketCatalogue");
const loadIndexHeatmap = () => import("./components/IndexHeatmap");
const loadPaperJournal = () => import("./components/PaperJournal");
const loadResearchNotebook = () => import("./components/ResearchNotebook");
const loadResearchActivity = () => import("./components/ResearchActivity");
const LongTermInvestorDesk = lazy(loadLongTermDesk);
const OptionsDesk = lazy(loadOptionsDesk);
const MarketCatalogue = lazy(loadMarketCatalogue);
const IndexHeatmap = lazy(loadIndexHeatmap);
const PaperJournal = lazy(loadPaperJournal);
const ResearchNotebook = lazy(loadResearchNotebook);
const ResearchActivity = lazy(loadResearchActivity);
const PAGE_OPTIONS: Array<{ id: Page; label: string }> = [
  { id: "overview", label: "Command centre" }, { id: "guide", label: "How to use" }, { id: "heatmap", label: "Market heatmaps" }, { id: "directory", label: "Market directory" }, { id: "ipo", label: "IPO intelligence" }, { id: "activity", label: "Agent activity" }, { id: "notebook", label: "Research notebook" }, { id: "paper", label: "Paper trading journal" }, { id: "research", label: "Stock research" },
  { id: "institutional", label: "Institutional activity" }, { id: "charts", label: "Charts" },
  { id: "options", label: "Options" }, { id: "scanner", label: "Market scanner" },
  { id: "strategy", label: "Strategy lab" }, { id: "backtest", label: "Backtest" }
];
const PRELOAD_BY_PAGE: Partial<Record<Page, () => Promise<unknown>>> = {
  research: loadLongTermDesk, institutional: loadLongTermDesk,
  options: loadOptionsDesk, directory: loadMarketCatalogue, ipo: loadMarketCatalogue,
  heatmap: loadIndexHeatmap, paper: loadPaperJournal,
  notebook: loadResearchNotebook, activity: loadResearchActivity
};

// One coherent sidebar icon set: same grid, stroke weight and optical size.
const NAV_ICON_PATHS: Record<Page, string> = {
  overview: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  activity: "M12 21a9 9 0 1 1 9-9M12 7v5l3 2",
  notebook: "M6 3h13v18H6zM9 3v18M9 8h6M9 12h6",
  scanner: "M3 12h4l2.5-6 4 12L16 12h5",
  research: "M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM15.5 15.5 21 21",
  institutional: "M4 21V10M9.5 21V10M14.5 21V10M20 21V10M3 10l9-6 9 6zM3 21h18",
  heatmap: "M4 4h4v4H4zM10 4h4v4h-4zM16 4h4v4h-4zM4 10h4v4H4zM10 10h4v4h-4zM16 10h4v4h-4zM4 16h4v4H4zM10 16h4v4h-4zM16 16h4v4h-4z",
  directory: "M4 6h16M4 12h16M4 18h10",
  ipo: "M12 3v13M7 11l5-5 5 5M5 21h14",
  charts: "M4 20V10M9 20V4M14 20v-8M19 20V7",
  options: "M12 3l8 9-8 9-8-9zM12 8v8M8.5 12h7",
  paper: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
  strategy: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1",
  backtest: "M4 5a8 8 0 1 1-1 6M4 5v5h5M12 8v4l3 2",
  guide: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5 13 13l-4.5 2.5L11 11z"
};
function NavIcon({ page }: { page: Page }) {
  return <svg className="v2-nav-svg" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={NAV_ICON_PATHS[page]} /></svg>;
}

function preloadPage(page: Page) {
  // Warm the chunk on nav hover/focus so the view opens instantly;
  // a failed prefetch is silent — LazyView handles errors on open.
  void PRELOAD_BY_PAGE[page]?.().catch(() => undefined);
}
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
const regimeLabel: Record<MarketRegime, string> = {
  BULLISH: "Bullish", MIXED: "Mixed", BEARISH: "Bearish", UNAVAILABLE: "Unavailable"
};

function downloadCsv(rows: ScanResult[]) {
  const csv = toCsv(
    ["symbol","name","status","reason","last_price","day_change_pct","sma20","sma50","sma200","rsi14","atr14","relative_volume","reference_level","invalidation_level","measured_move","risk_reward","theoretical_quantity","position_value_inr","risk_budget_inr","source_session_date"],
    rows.map(r => [r.symbol, r.name, r.action, r.reason, r.lastPrice, r.changePct, r.sma20, r.sma50, r.sma200, r.rsi14, r.atr14, r.relativeVolume, r.trigger, r.stop, r.target, r.riskReward, r.quantity, r.positionValueInr, r.riskBudgetInr, r.sourceSessionDate ?? ""])
  );
  downloadCsvFile(csvFilename("scanner"), csv);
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

function ActionPill({ action }: { action: ScanAction }) {
  return <span className={`action-pill action-${action.toLowerCase().replaceAll("_", "-")}`}>{actionLabel[action]}</span>;
}

function App() {
  const [paperState, setPaperState] = useState<{positions: PaperPosition[]; readError: boolean; available: boolean}>(() => {
    let raw: string | null;
    try { raw = localStorage.getItem(PAPER_KEY); } catch { return { positions: [], readError: false, available: false }; }
    try { return { positions: decodePaper(raw), readError: false, available: true }; }
    catch { return { positions: [], readError: true, available: false }; }
  });
  const updatePaper = (positions: PaperPosition[]) => {
    if (paperState.readError) return;
    let available = true;
    try { localStorage.setItem(PAPER_KEY, JSON.stringify(positions)); } catch { available = false; }
    setPaperState({ positions, readError: false, available });
  };
  const [notebookInitial] = useState(() => {
    let raw: string | null;
    try { raw = localStorage.getItem(NOTEBOOK_KEY); } catch { return {notes: [] as ResearchNote[], readError: false, available: false}; }
    try { return {notes: decodeNotebook(raw), readError: false, available: true}; }
    catch { return {notes: [] as ResearchNote[], readError: true, available: false}; }
  });
  const [notebook, setNotebook] = useState(notebookInitial.notes);
  const [notebookStorage, setNotebookStorage] = useState(notebookInitial.available);
  useEffect(() => {
    if (notebookInitial.readError || notebook === notebookInitial.notes) return;
    try { localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(notebook)); setNotebookStorage(true); }
    catch { setNotebookStorage(false); }
  }, [notebook, notebookInitial]);
  const saveNote = (symbol: string, note: string) => { if (!notebookInitial.readError) setNotebook(prev => saveResearchNote(prev, symbol, note)); };
  const pin = (symbol: string) => { if (!notebookInitial.readError) setNotebook(prev => prev.some(n => n.symbol === symbol) ? prev : saveResearchNote(prev, symbol, "")); };
  const pinListing = (listing: import("./lib/market-catalogue").Listing, asOf: string) => {
    if (!notebookInitial.readError) setNotebook(prev => pinDirectoryNote(prev, listing, asOf));
  };
  const [activePage, setActivePage] = useState<Page>(readPageFromLocation);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    closeButtonRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") { setMobileMenuOpen(false); return; }
      if (event.key !== "Tab") return;
      const buttons = Array.from(sidebarRef.current?.querySelectorAll<HTMLButtonElement>("button") ?? []).filter(button => button.getClientRects().length > 0);
      const first = buttons[0], last = buttons.at(-1);
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    }
    const media = window.matchMedia("(min-width: 901px)");
    const onResize = () => { if (media.matches) setMobileMenuOpen(false); };
    document.addEventListener("keydown", onKey);
    media.addEventListener("change", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      media.removeEventListener("change", onResize);
      menuButtonRef.current?.focus();
    };
  }, [mobileMenuOpen]);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">(() => {
    if (typeof window === "undefined") return "light";
    try {
      return window.localStorage.getItem("nifty-v2-theme") === "light" ? "light" : "dark";
    } catch {
      return "light";
    }
  });
  const [researchSymbol, setResearchSymbol] = useState("RELIANCE");
  const [initialSnapshot] = useState(() => { try { return decodeScanSnapshot(localStorage.getItem(SNAPSHOT_KEY)); } catch { return null; } });
  const [data, setData] = useState<ScanResponse | null>(initialSnapshot);
  const [restoredSnapshot, setRestoredSnapshot] = useState(!!initialSnapshot);
  const [snapshotStorage, setSnapshotStorage] = useState(true);
  const [loading, setLoading] = useState(false);
  const scanInFlight = useRef(false);
  const [activity, setActivity] = useState<Activity[]>(() => { try { return decodeActivity(window.localStorage.getItem(ACTIVITY_KEY)); } catch { return []; } });
  const [activityStorage, setActivityStorage] = useState(true);
  useEffect(() => { try { window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(activity)); } catch { setActivityStorage(false); } }, [activity]);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("ALL");
  const [search, setSearch] = useState("");
  const [chartSymbol, setChartSymbol] = useState("^NSEI");
  const [capital, setCapital] = useState(String(initialSnapshot?.params.capitalInr ?? 100000));
  const [risk, setRisk] = useState(String(initialSnapshot?.params.requestedRiskInr ?? 1000));
  const [backtestYears, setBacktestYears] = useState("5");
  const [backtestCostBps, setBacktestCostBps] = useState("15");
  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestData, setBacktestData] = useState<BacktestResponse | null>(null);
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
      window.localStorage.setItem("nifty-v2-theme", theme);
    } catch {
      // Keep the theme toggle usable when browser storage is unavailable.
    }
  }, [theme]);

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
    if (scanInFlight.current) return;
    scanInFlight.current = true;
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
      if (!validScanResponse(payload)) throw new Error("Unexpected scanner response.");
      const result = payload;
      const event = recordActivity(result, forceRefresh ? "manual" : "navigation");
      setActivity(previous => appendActivity(previous, event));
      if (!canPreserveScan(result)) {
        // Preserve the last usable snapshot rather than replacing it with a failed run.
        setData(previous => previous ?? result);
        setError("Scan returned no usable equity coverage or market context. Retry later.");
        return;
      }
      setData(result);
      setRestoredSnapshot(false);
      try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(result)); setSnapshotStorage(true); }
      catch { setSnapshotStorage(false); }
    } catch (caught) {
      const event = recordActivity(null, forceRefresh ? "manual" : "navigation");
      setActivity(previous => appendActivity(previous, event));
      setError(caught instanceof Error
        ? `${caught.message} Ensure the app is running through Vercel Dev or deployed on Vercel.`
        : "Could not connect to the scanner.");
    } finally {
      scanInFlight.current = false;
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
      setBacktestData(payload as BacktestResponse);
    } catch (caught) {
      setBacktestError(caught instanceof Error ? caught.message : "Could not connect to the backtest service.");
    } finally {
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

  function navigate(page: Page, heatmapScope?: string) {
    setMobileMenuOpen(false);
    const url = new URL(window.location.href);
    url.searchParams.set("view", page);
    if(page==="heatmap"&&heatmapScope)url.searchParams.set("scope",heatmapScope);else url.searchParams.delete("scope");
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

  const rows = useMemo(() => filterScanResults(data?.results ?? [], filter, search), [data, filter, search]);
  const sourceSessions = useMemo(() => data ? summarizeSourceSessions(data) : null, [data]);
  const coverage = useMemo(() => scanCoverage(data?.results ?? []), [data]);
  const settingsChanged = !!data && (data.params.capitalInr !== Number(capital) || data.params.requestedRiskInr !== Number(risk));
  const watchlistEmpty = loading ? "Refreshing scanner…"
    : error && !data ? "Scanner unavailable. Try again above."
    : !data ? "No scan loaded. Select Scan market to begin."
    : "No stocks match this filter.";
  const triggeredCount = data?.results.filter((row) => row.action === "TRIGGERED").length ?? 0;
  const watchCount = data?.results.filter((row) => row.action === "WATCH").length ?? 0;
  const errorCount = data?.results.filter((row) => row.action === "ERROR").length ?? 0;
  const riskCapHit = data !== null && data.params.effectiveRiskInr < data.params.requestedRiskInr;

  return (
    <main className={`app-shell v2-shell theme-${theme}`} data-page={activePage}>
      <aside ref={sidebarRef} id="v2-navigation" className="v2-sidebar" role={mobileMenuOpen ? "dialog" : undefined} aria-modal={mobileMenuOpen || undefined} aria-label="Main workspace navigation" data-open={mobileMenuOpen} data-compact={sidebarCompact}>
        <button className="v2-brand" onClick={() => navigate("overview")}><img className="v2-logo" src="/logo.svg" alt="" width="42" height="42" /><span className="v2-brand-copy"><strong>Nifty</strong><small>Intelligence</small></span></button>
        <button ref={closeButtonRef} className="v2-close" onClick={() => setMobileMenuOpen(false)} aria-label="Close menu">×</button>
        {[
          { name: "Workspace", pages: ["overview", "guide", "activity", "notebook", "scanner", "research", "institutional"] },
          { name: "Market tools", pages: ["heatmap", "directory", "ipo", "charts", "options"] },
          { name: "Research lab", pages: ["paper", "strategy", "backtest"] }
        ].map(group => <div className="v2-nav-group" key={group.name}>
          <span className="v2-nav-label">{group.name}</span>
          {PAGE_OPTIONS.filter(page => group.pages.includes(page.id)).sort((a,b) => group.pages.indexOf(a.id)-group.pages.indexOf(b.id)).map(page => <button key={page.id} className={"v2-nav-item " + (activePage === page.id ? "is-active" : "")} aria-current={activePage === page.id ? "page" : undefined} title={page.label} onMouseEnter={() => preloadPage(page.id)} onFocus={() => preloadPage(page.id)} onClick={() => navigate(page.id)}><span className="v2-nav-icon" aria-hidden="true"><NavIcon page={page.id} /></span><span className="v2-nav-text">{page.label}</span></button>)}
        </div>)}
        <div className="v2-sidebar-end"><div className="v2-research-mode"><i/> <span>Research only<small>Order execution disabled</small></span></div><button className="v2-collapse" onClick={() => setSidebarCompact(v => !v)} aria-label={sidebarCompact ? "Expand sidebar" : "Collapse sidebar"}>{sidebarCompact ? "»" : "« Collapse sidebar"}</button></div>
      </aside>
      {mobileMenuOpen && <button className="v2-scrim" tabIndex={-1} aria-label="Close menu" onClick={() => setMobileMenuOpen(false)} />}
      <div className="v2-main" data-compact={sidebarCompact} aria-hidden={mobileMenuOpen || undefined}>
      <header className="v2-header">
        <img className="v2-header-logo" src={theme === "light" ? "/logo-light.svg" : "/logo.svg"} alt="Nifty Intelligence" width="34" height="34" /><button ref={menuButtonRef} aria-controls="v2-navigation" className="v2-menu" onClick={() => setMobileMenuOpen(true)} aria-label="Open navigation" aria-expanded={mobileMenuOpen}>☰</button>
        <div className="v2-breadcrumb"><small>Workspace</small><strong>{PAGE_OPTIONS.find(page => page.id === activePage)?.label}</strong></div>
        <GlobalSearch pages={PAGE_OPTIONS} onResearch={openResearchSymbol} onNavigate={id=>{if(PAGE_OPTIONS.some(page=>page.id===id))navigate(id as Page);}}/>
        <button className="v2-theme" type="button" onClick={() => setTheme(theme === "dark" ? "light" : "dark")} aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}>{theme === "dark" ? "☀" : "☾"}</button>
      </header>
      {(activePage === "research" || activePage === "institutional") && (
        <LazyView label={activePage === "institutional" ? "Institutional activity" : "Stock research"} onHome={() => navigate("overview")}>
          <LongTermInvestorDesk
            key={activePage + ":" + researchSymbol}
            initialTab={activePage === "institutional" ? "institutional" : "research"}
            initialSymbol={researchSymbol} showTabs={false} onNavigateStock={openResearchSymbol}
          />
        </LazyView>
      )}

      <div className="quant-lab-content page-content-shell">
      {activePage === "guide" && <HowToUse onNavigate={id => navigate(id as Page)} />}
      {activePage === "overview" && <div className="page-view page-overview">
      <section className="dashboard-intro">
        <div><div className="section-kicker">NSE / research workspace</div>
          <h1>Market command centre</h1>
          <p>Daily market context, equity research and screening in one workspace.</p>
        </div>
        <button className="scan-button" onClick={() => void scan(true)} disabled={loading}>
          {loading ? "Refreshing…" : "↻ Refresh market"}
        </button>
      </section>
      <section className="verdict-strip" aria-label="Market verdict" aria-busy={loading}>
        <div><span className="section-kicker">Market verdict</span><strong>{data ? regimeLabel[data.market.regime] + " regime" : loading ? "Loading market…" : "Verdict unavailable"}</strong><small>{data ? `${triggeredCount} triggered · ${watchCount} watch · VIX ${data.market.vix ?? "—"}` : "Refresh to load source-labelled data"}</small></div>
        <div className="verdict-meta"><span>{data?.dataSource ?? "Source pending"}</span><span>{data ? "As of " + new Date(data.generatedAt).toLocaleString("en-IN",{timeZone:"Asia/Kolkata"}) + " IST" : "As of —"}</span>{data&&(restoredSnapshot||error)&&<b>Stale / previous snapshot</b>}</div>
      </section>
      {loading && !data && <div className="ui-skeleton" role="status" aria-label="Loading market data"><span/><span/><span/></div>}
      <FreshnessBadge source={data?.dataSource ?? "Yahoo Finance daily candles (unofficial)"} asOf={data?.generatedAt ?? null} sessionDate={sourceSessions?.latestObservedDate ?? null} cached={!!data?.cached} restored={restoredSnapshot} unavailable={!data && !!error} />
      <div className="dashboard-status" role="status">
        <span>{loading ? "Fetching market data…" : error ? (data ? "Refresh failed · previous snapshot" : "Market data unavailable") : restoredSnapshot ? "Saved browser snapshot · refresh pending" : data ? "Last scan: " + new Date(data.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }) + " IST" : "Awaiting market data"}</span>
        <span>Research only · no orders placed</span>
      </div>
      {restoredSnapshot && <p className="inline-warning" role="status">Saved browser snapshot · historical data only. Refresh to confirm current availability.</p>}
      {!snapshotStorage && <p className="inline-warning" role="status">Browser storage unavailable. The scan will not be retained after reload.</p>}
      {error && <div className="error-banner"><strong>Scanner unavailable</strong><span>{error}</span></div>}
      {data?.warnings.map(warning => <div className="inline-warning" key={warning}>{warning}</div>)}

      <section className="market-strip" aria-label="Market overview">
        <div className="market-card">
          <div className="metric-label">NIFTY 50 <span className="tiny-tag">Index</span></div>
          <div className="metric-value"><AnimatedNumber value={data?.market.lastPrice ?? null} /></div>
          <div className={`metric-change ${data?.market.changePct == null ? "" : data.market.changePct >= 0 ? "positive" : "negative"}`}>{pct(data?.market.changePct ?? null)} <span>last daily candle</span></div>
        </div>
        <div className="market-card">
          <div className="metric-label">Market regime</div>
          <div className="regime-line"><span className={`regime-dot regime-${(data?.market.regime ?? "UNAVAILABLE").toLowerCase()}`}></span><strong>{regimeLabel[data?.market.regime ?? "UNAVAILABLE"]}</strong></div>
          <div className="metric-foot">50 / 200-day trend filter</div>
        </div>
        <div className="market-card">
          <div className="metric-label">INDIA VIX <span className="tiny-tag">Volatility</span></div>
          <div className="metric-value"><AnimatedNumber value={data?.market.vix ?? null} /></div>
          <div className="metric-foot"><span className={`vix-label vix-${(data?.market.vixLabel ?? "UNAVAILABLE").toLowerCase()}`}>{(data?.market.vixLabel ?? "UNAVAILABLE").replace("_", " ")}</span><span> · indicative context</span></div>
        </div>
        <div className="market-card market-card-last">
          <div className="metric-label">Long setups triggered</div>
          <div className="metric-value"><AnimatedNumber value={data ? triggeredCount : null} digits={0} /><span className="metric-suffix"> of {data?.results.length ?? "—"}</span></div>
          <div className="metric-foot">{data ? `${watchCount} to watch · ${errorCount} data ${errorCount===1?"error":"errors"}` : "Awaiting scan"}</div>
        </div>
      </section>
      <div className="v2-dashboard-grid">
        <div className="v2-chart-panel"><MarketChart symbol={chartSymbol} onSelectSymbol={setChartSymbol}/></div>
        <section className="v2-intelligence" aria-label="Research scan status">
          <div className="section-kicker">Why / risk</div><h2>Decision check</h2>
          <div className="v2-agent-state"><i/><strong>{loading ? "Scanning market" : error ? "Data provider unavailable" : data ? "Scan received" : "Awaiting scan"}</strong></div>
          <p>Why: regime + triggered/watch rules. Risk: stale/unofficial data, invalidation below reference levels, drawdown before return. Log thesis before paper entry.</p>
          {([{label:"Triggered setups",value:triggeredCount},{label:"Watch candidates",value:watchCount},{label:"Provider errors",value:errorCount}]).map(item => <div className="v2-count" key={item.label}><span>{item.label}</span><strong>{data ? item.value : "—"}</strong></div>)}
          <button className="v2-outline" onClick={() => navigate("activity")}>Decision log / activity ↗</button>
          <button className="v2-outline" onClick={() => navigate("scanner")}>Open market scanner ↗</button>
          <button className="v2-outline" onClick={() => navigate("strategy")}>Open strategy lab ↗</button>
        </section>
      </div>
      <MarketPulse onExplore={()=>navigate("heatmap")} onChart={openChart}/>
      <DailyWorkflow onNavigate={id => navigate(id as Page)} regimeLabel={regimeLabel[data?.market.regime ?? "UNAVAILABLE"]} triggered={triggeredCount} watch={watchCount} hasData={!!data} />
      <SectorOverview onScope={scope=>navigate("heatmap",scope)} onExplore={()=>navigate("heatmap")}/>
      <ResultsCalendar />
      <section className="dashboard-workspaces" aria-label="Research tools">
        <div className="dashboard-section-heading"><h2>Research workspace</h2><p>Choose a tool to investigate the market.</p></div>
        <div className="workspace-grid">
          {[
            { id: "research", icon: "01", title: "Stock research", desc: "Fundamentals, valuation and company disclosures." },
            { id: "institutional", icon: "02", title: "Institutional activity", desc: "Disclosed deals and market-wide flows." },
            { id: "scanner", icon: "03", title: "Market scanner", desc: "Daily setups, watchlist and data-quality checks." },
            { id: "charts", icon: "04", title: "Charts", desc: "Price history and technical indicators." },
            { id: "strategy", icon: "05", title: "Strategy lab", desc: "Research candidates and validation gates." },
            { id: "backtest", icon: "06", title: "Backtest", desc: "Historical performance and limitations." },
            { id: "paper", icon: "07", title: "Paper trading journal", desc: "Record hypothetical entries and exits with costs." },
            { id: "options", icon: "08", title: "Options", desc: "Provider-backed contracts and option chains." }
          ].map(tool => <button key={tool.id} className="workspace-tile" onMouseEnter={() => preloadPage(tool.id as Page)} onFocus={() => preloadPage(tool.id as Page)} onClick={() => navigate(tool.id as Page)}>
            <span className="workspace-index">{tool.icon}</span><span><strong>{tool.title}</strong><small>{tool.desc}</small></span><span aria-hidden="true">↗</span>
          </button>)}
        </div>
      </section>


      </div>}
      {(activePage === "directory" || activePage === "ipo") && <LazyView label={activePage === "ipo" ? "IPO intelligence" : "Market directory"} onHome={() => navigate("overview")}><MarketCatalogue key={activePage} ipo={activePage==="ipo"} onResearch={openResearchSymbol} onChart={openChart} onPinListing={pinListing} savedSymbols={notebook.map(n=>n.symbol)} notebookBlocked={notebookInitial.readError}/></LazyView>} 
      {activePage === "heatmap" && <LazyView label="Market heatmaps" onHome={() => navigate("overview")}><IndexHeatmap onChart={openChart}/></LazyView>}
      {activePage === "paper" && <LazyView label="Paper trading journal" onHome={() => navigate("overview")}><PaperJournal positions={paperState.positions} onChange={updatePaper} storageAvailable={paperState.available} storageError={paperState.readError} onResearch={openResearchSymbol}/></LazyView>}
      {activePage === "notebook" && <LazyView label="Research notebook" onHome={() => navigate("overview")}><ResearchNotebook notes={notebook} onSave={saveNote} onRemove={symbol=>setNotebook(prev=>prev.filter(n=>n.symbol!==symbol))} onResearch={openResearchSymbol} onChart={openChart} storageAvailable={notebookStorage} storageError={notebookInitial.readError} onPinListing={pinListing}/></LazyView>}
      {activePage === "activity" && <LazyView label="Agent activity" onHome={() => navigate("overview")}><ResearchActivity events={activity} busy={loading} storageAvailable={activityStorage} onScan={() => void scan(true)}/></LazyView>}
      {activePage === "charts" && <MarketChart symbol={chartSymbol} onSelectSymbol={setChartSymbol} />}

      {activePage === "scanner" && <>
      <div className="scanner-toolbar">
        <details className="control-details">
          <summary><span>Position calculator</span><small>{inr0.format(Number(capital) || 0)} capital · {inr0.format(Number(risk) || 0)} risk/trade · theoretical sizing only</small><span className="control-details-action">Adjust</span></summary>
      <section className="control-panel" aria-label="Position calculator settings">
        <label className="field">
          <span>Trading capital <small>INR</small></span>
          <div className="input-wrap"><span>₹</span><input aria-label="Trading capital in rupees" type="text" inputMode="numeric" autoComplete="off" value={capital ? Number(capital).toLocaleString("en-IN") : ""} onChange={(event) => setCapital(event.target.value.replace(/\D/g, "").slice(0, 9))} /></div>
        </label>
        <label className="field">
          <span>Risk per trade <small>INR</small></span>
          <div className="input-wrap"><span>₹</span><input aria-label="Requested risk per trade in rupees" type="text" inputMode="numeric" autoComplete="off" value={risk ? Number(risk).toLocaleString("en-IN") : ""} onChange={(event) => setRisk(event.target.value.replace(/\D/g, "").slice(0, 8))} /></div>
          <small className="field-hint">Auto-capped at 1% of capital</small>
        </label>
      </section>
        </details>
        <button className="scan-button" onClick={() => void scan(true)} disabled={loading || Number(capital) <= 0 || Number(risk) <= 0}>
          {loading ? <><span className="spinner"></span> Scanning…</> : <><span>↻</span> Scan market</>}
        </button>
      </div>

      {riskCapHit && <div className="inline-warning">Your requested risk exceeds 1% of capital. Position sizes use the capped risk of {inr0.format(data?.params.effectiveRiskInr ?? 0)}.</div>}
      {data?.warnings.map((warning) => <div className="inline-warning" key={warning}>{warning}</div>)}
      {error && <div className="error-banner"><strong>Scanner unavailable</strong><span>{error}</span><button onClick={() => void scan(true)}>Try again</button></div>}

      </>}
      {activePage === "options" && <LazyView label="Options" onHome={() => navigate("overview")}><OptionsDesk /></LazyView>}

      {activePage === "strategy" && <section id="strategy-lab" className="opportunity-section" aria-labelledby="opportunity-title">
        <div className="backtest-heading">
          <div>
            <div className="section-kicker">Market research / opportunity scanner</div>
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
                { value: "all", label: "Core stocks + indices", hint: "25 core equities + supported indices" },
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
            <p>Defaults: validated core research universe (25 equities + supported indices) · all validated strategies · both directions · daily · at least {Math.max(30, Number(minimumTradesForRanking) || 30)} training trades. Ranking uses validation expectancy; the final test is displayed separately and never used to sort.</p>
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
                <div className="section-kicker">Shortlist / current setup + validation</div>
                <h3 id="recommended-title">Recommended setups to review</h3>
                <p>Separate from the full ranking. A candidate appears only with an active daily signal, positive validation expectancy and validation profit factor of at least 1.0. Candidates stay in validation-rank order; the final-test result is shown but does not decide which setups appear.</p>
              </div>
              <span className="recommended-count">{recommendedCandidates.length} / 5</span>
            </div>
            {recommendedCandidates.length > 0
              ? <div className="recommendation-grid">
                  {recommendedCandidates.map((candidate) => <article className="recommendation-card" key={candidate.symbol + candidate.strategy + candidate.direction}>
                    <div className="recommendation-card-top">
                      <span className="action-pill action-triggered">Passes shortlist rules</span>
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
                    <p className="recommendation-disclaimer">{candidate.executionStatus === "SHORT_THEORETICAL_ONLY" ? "Short-side hypothesis only; not execution-ready." : "Research candidate only; not a buy recommendation."}</p>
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
            <div><strong>Ranked research candidates</strong><span>Sorted only by validation expectancy in R per trade. Final test is for confirmation, not ranking.</span></div>

          </div>
          <div className="opportunity-mobile-list" aria-label="Ranked research candidates for mobile">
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
              <thead><tr><th>RANK</th><th>Instrument</th><th>STRATEGY</th><th>DIRECTION</th><th>LATEST SETUP</th><th>VALIDATION EXP. R</th><th>VALIDATION PF</th><th>VALIDATION RETURN</th><th>VALIDATION DD</th><th>TRADES TRAIN / VAL / TEST</th><th>FINAL TEST RETURN</th></tr></thead>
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
      {activePage === "scanner" && <section id="setup-watchlist" className="results-section v2-watchlist" aria-labelledby="watchlist-title" aria-busy={loading}>
        <div className="results-heading">
          <div>
            <div className="section-kicker">Scanner output</div>
            <h2 id="watchlist-title">Setup watchlist <span className="heading-count">{data ? data.results.length : "—"}</span></h2>
          </div>
          <div className="results-actions">
            <div className="search-wrap"><span>⌕</span><input aria-label="Search ticker or company" placeholder="Find a stock…" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
            <button className="export-button" disabled={!rows.length || loading || !!error || settingsChanged || restoredSnapshot} onClick={() => downloadCsv(rows)}><span>↓</span> Export scanner CSV</button>
            <button className="export-button" disabled={!notebook.length} onClick={() => downloadCsvFile(csvFilename("watchlist"), toCsv(["symbol","note","saved_at"], notebook.map(n=>[n.symbol,n.note,n.savedAt])))}><span>↓</span> Export watchlist CSV</button>
          </div>
        </div>

        <FreshnessBadge source={data?.dataSource ?? "Yahoo Finance daily candles (unofficial)"} asOf={data?.generatedAt ?? null} sessionDate={sourceSessions?.latestObservedDate ?? null} cached={!!data?.cached} restored={restoredSnapshot} unavailable={!data && !!error} />
        <PresetScans results={data?.results ?? []} regime={data?.market.regime ?? "UNAVAILABLE"} hasData={!!data} onChart={openChart} savedSymbols={notebook.map(n=>n.symbol)} onSave={pin} saveDisabled={notebookInitial.readError} />
        <CustomScanBuilder results={data?.results ?? []} hasData={!!data} onChart={openChart} savedSymbols={notebook.map(n=>n.symbol)} onSave={pin} saveDisabled={notebookInitial.readError} />
        <AlertCentre results={data?.results ?? []} regime={data?.market.regime ?? "UNAVAILABLE"} hasData={!!data} savedSymbols={notebook.map(n=>n.symbol)} scanAsOf={data?.generatedAt ?? null} source={data?.dataSource ?? "Yahoo Finance daily candles (unofficial)"} onChart={openChart} />
        <DeliveryContext />
        <div className="v2-scan-summary" role="status" aria-label="Scan coverage">
          <span>{loading ? "Refreshing market research" : data ? coverage.usable + " of " + coverage.counts.ALL + " instruments usable" : "Awaiting scan"}</span>
          {data && <span>{coverage.counts.ERROR + coverage.counts.INSUFFICIENT_DATA} with data gaps · {rows.length} displayed</span>}
          {data && <span>Snapshot: {new Date(data.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })} IST{restoredSnapshot ? " · saved browser snapshot" : data.cached ? " · cached" : ""}</span>}
        </div>
        {sourceSessions && <div className="v2-scan-summary" role="status" aria-label="Source sessions">
          <span>Latest observed session (IST): {sourceSessions.latestObservedDate ?? "Unknown"}</span>
          <span>{sourceSessions.alignment === "MIXED" ? "Mixed source dates" : sourceSessions.alignment === "INCOMPLETE" ? "Source dates incomplete" : "Source dates agree"}</span>
          {sourceSessions.indexDate && <span>Nifty 50: {sourceSessions.indexDate}</span>}
          {sourceSessions.vixDate && <span>India VIX: {sourceSessions.vixDate}</span>}
          {sourceSessions.olderStockDates > 0 && <span>Usable stocks with earlier dates: {sourceSessions.olderStockDates}</span>}
          {sourceSessions.missingStockDates > 0 && <span>Usable stocks without dates: {sourceSessions.missingStockDates}</span>}
          <span>Exchange-calendar freshness not verified</span>
        </div>}
        {data && (error || settingsChanged || restoredSnapshot) && <p className="inline-warning" role="status">Previous snapshot shown. {error ? "Refresh failed; values are not current." : restoredSnapshot ? "Saved browser snapshot; refresh before exporting." : "Risk settings changed; scan again to update theoretical quantities."}</p>}
        {!snapshotStorage && <p className="inline-warning" role="status">Browser storage unavailable. The scan will not be retained after reload.</p>}
        <div className="filter-row" role="group" aria-label="Filter scanner results">
          {scanFilters.map((item) => (
            <button key={item} type="button" aria-pressed={filter === item} className={`filter-tab ${filter === item ? "selected" : ""}`} onClick={() => setFilter(item)}>
              {item === "ALL" ? "All stocks" : actionLabel[item]}
              <span>{data ? coverage.counts[item] : "—"}</span>
            </button>
          ))}
          {(search || filter !== "ALL") && <button className="filter-tab" type="button" onClick={() => { setSearch(""); setFilter("ALL"); }}>Clear filters</button>}
        </div>

        <div className="watchlist-mobile-list" aria-label="Stock watchlist for mobile">
          {!loading && rows.map((row) => <article className="watchlist-mobile-card" key={`mobile-${row.symbol}`}>
            <div className="watchlist-mobile-card-head">
              <div className="stock-cell"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small></div>
              <ActionPill action={row.action} /><button type="button" className="watch-chart-open" onClick={() => openChart(row.symbol)}>Chart ↗</button>
            </div>
            <button type="button" className="v2-pin" disabled={notebookInitial.readError||notebook.some(n=>n.symbol===row.symbol)} onClick={()=>pin(row.symbol)}>{notebook.some(n=>n.symbol===row.symbol)?"Saved to notebook":notebookInitial.readError?"Notebook unavailable":"＋ Save to notebook"}</button>
            <p className="watchlist-mobile-reason">{row.reason}</p>
            <div className="watchlist-mobile-price">
              <span><small>LAST PRICE</small><strong>{fixed(row.lastPrice)}</strong></span>
              <span><small>DAY CHANGE</small><strong className={row.changePct == null ? "" : row.changePct >= 0 ? "positive" : "negative"}>{pct(row.changePct)}</strong></span>
            </div>
            <div className="watchlist-mobile-metrics">
              <span><small>RSI 14</small><b>{fixed(row.rsi14, 1)}</b></span>
              <span><small>REL. VOL</small><b>{row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume, 2)}×`}</b></span>
              <span><small>REFERENCE</small><b>{fixed(row.trigger)}</b></span>
              <span><small>INVALIDATION</small><b>{fixed(row.stop)}</b></span>
              <span><small>MEASURED MOVE</small><b>{fixed(row.target)}</b></span>
              <span><small>QTY*</small><b>{row.quantity ? integer.format(row.quantity) : "—"}</b></span>
            </div>
          </article>)}
          {loading && <div className="empty-state">{watchlistEmpty}</div>}
          {!loading && rows.length === 0 && <div className="empty-state">{watchlistEmpty}</div>}
        </div>
        <div className="table-scroll watchlist-table-scroll" role="region" aria-label="Scanner results table" tabIndex={0}>
          <table>
            <caption className="v2-sr-only">Daily research snapshot, not live trading signals</caption>
            <thead><tr>
              <th>STOCK</th><th>STATUS / REASON</th><th>LAST PRICE</th><th>DAY %</th><th>RSI (14)</th><th>REL. VOL</th><th>REFERENCE LEVEL</th><th>INVALIDATION</th><th>MEASURED MOVE</th><th>QTY*</th>
            </tr></thead>
            <tbody>
              {loading && Array.from({ length: 7 }, (_, index) => <tr key={index} className="skeleton-row"><td colSpan={10}><span></span></td></tr>)}
              {!loading && rows.map((row) => (
                <tr key={row.symbol}>
                  <td><div className="stock-cell"><strong>{row.symbol.replace(".NS", "")}</strong><small>{row.name}</small><button type="button" className="watch-chart-open" onClick={() => openChart(row.symbol)}>Open chart ↗</button><button type="button" className="v2-pin" disabled={notebookInitial.readError||notebook.some(n=>n.symbol===row.symbol)} onClick={()=>pin(row.symbol)}>{notebook.some(n=>n.symbol===row.symbol)?"Saved":notebookInitial.readError?"Notebook unavailable":"＋ Save"}</button></div></td>
                  <td className="reason-cell"><ActionPill action={row.action} /><small title={row.reason}>{row.reason}</small></td>
                  <td className="number-cell">{fixed(row.lastPrice)}</td>
                  <td className={`number-cell ${row.changePct == null ? "" : row.changePct >= 0 ? "positive" : "negative"}`}>{pct(row.changePct)}</td>
                  <td className="number-cell">{fixed(row.rsi14, 1)}</td>
                  <td className="number-cell">{row.relativeVolume === null ? "—" : `${fixed(row.relativeVolume, 2)}×`}</td>
                  <td className="number-cell">{fixed(row.trigger)}</td>
                  <td className="number-cell risk-cell">{fixed(row.stop)}</td>
                  <td className="number-cell target-cell">{fixed(row.target)}</td>
                  <td className="number-cell qty-cell">{row.quantity ? integer.format(row.quantity) : "—"}</td>
                </tr>
              ))}
              {(!loading && rows.length === 0) && <tr><td colSpan={10} className="empty-state">{watchlistEmpty}</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="table-foot"><span>* Theoretical quantity only, capped at {data?.params.maxPositionPct ?? 10}% of capital and {data?.params.maxRiskPct ?? 1}% risk per trade.</span><span>{data?.dataSource ?? "Awaiting market data"}</span></div>
      </section>}
      {activePage === "backtest" && <section id="backtest-lab" className="backtest-section" aria-labelledby="backtest-title">
        <div className="backtest-heading">
          <div>
            <div className="section-kicker">Strategy validation</div>
            <h2 id="backtest-title">Historical backtest</h2>
            <p>Replay completed daily candles, include estimated costs, and compare the rule set with Nifty 50. This is a simulation, not a forecast.</p>
          </div>
          {backtestData && <button className="export-button" onClick={() => downloadBacktestCsv(backtestData.trades)} disabled={backtestData.trades.length === 0}>↓ Export trades CSV</button>}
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
          <button className="scan-button backtest-run-button" onClick={() => void runBacktest()} disabled={backtestLoading || Number(capital) <= 0 || Number(risk) <= 0}>
            {backtestLoading ? <><span className="spinner"></span> Running test…</> : <><span>↗</span> Run backtest</>}
          </button>
        </div>
        <p className="backtest-hint">Historical data requests can take 30–60 seconds. Today's potentially incomplete candle is excluded. Cost is a configurable all-in estimate on each side, not a broker-specific tax calculation.</p>
        {backtestLoading && <div className="backtest-progress"><span className="spinner"></span> Loading multi-year daily history and replaying trades…</div>}
        {backtestError && <div className="error-banner"><strong>Backtest unavailable</strong><span>{backtestError}</span><button onClick={() => void runBacktest()}>Try again</button></div>}
        {backtestData && <>
          <div className="backtest-period-line">
            <span>FULL PERIOD <strong>{backtestData.period.startDate} → {backtestData.period.endDate}</strong></span>
            <span>SYMBOLS LOADED <strong>{backtestData.metrics.loadedSymbols} / 25</strong></span>
            <span>DATA SOURCE <strong>Yahoo Finance daily candles</strong></span>
          </div>
          {backtestData.dataQuality && <div className={`data-quality-panel data-quality-${backtestData.dataQuality.status.toLowerCase()}`}>
            <div className="data-quality-main">
              <div className="section-kicker">Data &amp; accounting gate</div>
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
            <div><div className="section-kicker">Holdout check</div><h3>Out-of-sample performance</h3><p>Latest 25% of the available post-warm-up period, evaluated separately from the full-period result.</p><small>{backtestData.outOfSample.period.startDate} → {backtestData.outOfSample.period.endDate}</small></div>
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
        <div className="rules-heading"><div className="section-kicker">BUILT-IN discipline</div><h2>How a setup is earned</h2><p>No black box. The screening rules are visible and testable.</p></div>
        <div className="rule-card"><span className="rule-number">01</span><div><strong>Trend alignment</strong><p>Close &gt; SMA 20 &gt; SMA 50 &gt; SMA 200.</p></div></div>
        <div className="rule-card"><span className="rule-number">02</span><div><strong>Breakout confirmation</strong><p>Daily close clears the prior 5-session high plus 0.1 × ATR(14), with relative volume at least 1.1×.</p></div></div>
        <div className="rule-card"><span className="rule-number">03</span><div><strong>Market + momentum filter</strong><p>Nifty must be bullish; RSI(14) must be between 50 and 70. A bearish regime blocks new long triggers.</p></div></div>
        <div className="rule-card"><span className="rule-number">04</span><div><strong>Defined risk sizing</strong><p>Invalidation is 1.5 × ATR below the reference level, measured move is 2R, risk is capped at 1% and position value at 10% of capital.</p></div></div>
      </section>}
      </div>

      <footer className="footer">
        <div className="footer-brand"><img className="footer-logo" src={theme === "light" ? "/logo-light.svg" : "/logo.svg"} alt="" width="34" height="34" /><span className="v2-brand-copy footer-brand-copy"><strong>Nifty</strong><small>Intelligence</small></span></div>
        <p>For research and educational screening only. Prices may be delayed, incomplete or wrong. Signals are not personalized financial advice or guaranteed outcomes. Confirm data, liquidity, slippage, corporate actions and your own risk limits before trading. No broker connection or automatic order execution is implemented.</p>
        <button type="button" className="guide-link footer-guide" onClick={() => navigate("guide")}>How to use</button><span className="footer-version">Research edition</span>
      </footer>
      <InstallPrompt />
      </div>
      <nav className="mobile-bottom-nav" aria-label="Primary">
        {([["overview","Home"],["scanner","Scanner"],["charts","Chart"],["notebook","Notebook"]] as Array<[Page,string]>).map(([id,label])=><button key={id} aria-current={activePage===id?"page":undefined} className={activePage===id?"is-active":""} onClick={()=>navigate(id)}>{label}</button>)}
        <button onClick={()=>setMobileMenuOpen(true)}>More</button>
      </nav>
    </main>
  );
}

export default App;


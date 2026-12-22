import { useEffect, useState } from "react";

export type WorkflowPage = "overview" | "scanner" | "charts" | "heatmap" | "notebook" | "paper" | "guide";
const KEY = "nifty-daily-workflow-v1";
const istToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

const steps: Array<{ id: string; minutes: string; title: string; question: string; body: string; page: WorkflowPage; action: string }> = [
  { id: "regime", minutes: "2 min", title: "Read the market first", question: "Is today friendly or hostile?", body: "Check the regime, breadth and India VIX below. Bearish regime with weak breadth means extra caution with every long idea today.", page: "overview", action: "Stay on command centre" },
  { id: "scanner", minutes: "3 min", title: "Build a shortlist", question: "Which stocks pass clear rules?", body: "Open the scanner, pick a preset by intent, and read why each stock matched. Save only the candidates you can explain in one sentence.", page: "scanner", action: "Open market scanner" },
  { id: "chart", minutes: "2 min", title: "Check the chart yourself", question: "Does the picture agree?", body: "Open each saved candidate's chart. Price against its averages, volume support, and whether the reference levels make sense. Messy chart, skip it.", page: "charts", action: "Open charts" },
  { id: "sector", minutes: "1 min", title: "Check sector context", question: "Is money flowing with it?", body: "Look at the heatmap. A strong stock in a strong sector needs less convincing than one fighting its sector.", page: "heatmap", action: "Open market heatmaps" },
  { id: "journal", minutes: "2 min", title: "Write it down, paper first", question: "What is my thesis and risk?", body: "Record the thesis in your notebook and any hypothetical trade in the paper journal. Reviewing your own notes is how you learn.", page: "notebook", action: "Open research notebook" }
];

export default function DailyWorkflow({ onNavigate, regimeLabel, triggered, watch, hasData }: {
  onNavigate: (page: WorkflowPage) => void; regimeLabel: string; triggered: number; watch: number; hasData: boolean;
}) {
  const [done, setDone] = useState<string[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? "null") as { date?: string; done?: string[] } | null;
      return raw?.date === istToday() && Array.isArray(raw.done) ? raw.done.filter(id => steps.some(s => s.id === id)) : [];
    } catch { return []; }
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify({ date: istToday(), done })); } catch { /* session-only */ } }, [done]);
  const next = steps.find(s => !done.includes(s.id));
  const toggle = (id: string) => setDone(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  return <section className="daily-workflow" aria-labelledby="workflow-title">
    <div className="workflow-head">
      <div>
        <h2 id="workflow-title">Your 10-minute daily routine</h2>
        <p>{hasData
          ? <>Today so far: regime is <strong>{regimeLabel.toLowerCase()}</strong>, <strong>{triggered}</strong> setup{triggered === 1 ? "" : "s"} passed every breakout rule and <strong>{watch}</strong> {watch === 1 ? "is" : "are"} worth watching. Work through the steps in order; tick each one off as you go.</>
          : "Work through the steps in order; tick each one off as you go. Refresh the market first so the numbers below are today's."}</p>
      </div>
      <div className="workflow-progress" aria-label={`${done.length} of ${steps.length} steps done`}>
        <strong>{done.length}/{steps.length}</strong><span>{next ? `Next: ${next.title}` : "Routine complete for today"}</span>
      </div>
    </div>
    <ol className="workflow-steps">
      {steps.map((step, i) => {
        const isDone = done.includes(step.id);
        const isNext = next?.id === step.id;
        return <li key={step.id} className={isDone ? "is-done" : isNext ? "is-next" : ""}>
          <button type="button" className="workflow-check" aria-pressed={isDone} aria-label={`Mark step ${i + 1}, ${step.title}, as ${isDone ? "not done" : "done"}`} onClick={() => toggle(step.id)}>{isDone ? "✓" : i + 1}</button>
          <div className="workflow-copy">
            <div className="workflow-step-head"><h3>{step.title}</h3><span>{step.minutes}</span></div>
            {isNext&&<><p className="workflow-question">{step.question}</p><p>{step.body}</p></>}
            <button type="button" className="guide-link" onClick={() => onNavigate(step.page)}>{step.action}</button>
          </div>
        </li>;
      })}
    </ol>
    <p className="workflow-note">Research only. This routine builds a shortlist with reasons you can check — it never places an order and nothing here is a recommendation. <button type="button" className="guide-link" onClick={() => onNavigate("guide")}>Read the full guide</button></p>
  </section>;
}

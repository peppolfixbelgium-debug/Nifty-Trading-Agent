import { describeFreshness } from "../lib/freshness";

export default function FreshnessBadge(props: {
  source: string; asOf?: string | null; sessionDate?: string | null;
  cached?: boolean; restored?: boolean; unavailable?: boolean;
}) {
  const f = describeFreshness(props);
  return <p className="freshness-badge" data-state={f.state} role="status">
    <span className="freshness-dot" aria-hidden="true" />
    <strong>{f.label}</strong><span>{f.detail}</span>
  </p>;
}

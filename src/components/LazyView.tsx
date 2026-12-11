import { Component, Suspense, type ReactNode } from "react";

/**
 * Premium loading + recovery shell for code-split workspace views.
 * A failed chunk (e.g. a stale tab after a new deployment) must never
 * leave a blank screen: offer a reload, which fetches the current
 * deployment, or a route back to the command centre.
 */
class ChunkErrorBoundary extends Component<
  { label: string; onHome: () => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <section className="v2-view-error" role="alert">
        <div className="section-kicker">Workspace update</div>
        <h2>{this.props.label} could not be loaded</h2>
        <p>
          This usually happens when the workspace was updated while this tab was
          open. Reloading fetches the current version; your saved notebook,
          paper journal and research activity stay in this browser.
        </p>
        <div className="v2-view-error-actions">
          <button className="scan-button" onClick={() => window.location.reload()}>
            Reload workspace
          </button>
          <button className="v2-outline" onClick={this.props.onHome}>
            Return to command centre
          </button>
        </div>
      </section>
    );
  }
}

function ViewLoading({ label }: { label: string }) {
  return (
    <section className="v2-view-loading" role="status" aria-busy="true" aria-label={`Loading ${label}`}>
      <img className="v2-loading-logo" src="/logo.svg" alt="" width="48" height="48" />
      <div className="section-kicker">Loading workspace</div>
      <h2>{label}</h2>
      <div className="v2-view-skeleton" aria-hidden="true">
        <span className="v2-skeleton-bar v2-skeleton-wide" />
        <span className="v2-skeleton-bar" />
        <span className="v2-skeleton-bar v2-skeleton-narrow" />
        <div className="v2-skeleton-grid">
          <span /><span /><span />
        </div>
      </div>
    </section>
  );
}

export default function LazyView({
  label,
  onHome,
  children
}: {
  label: string;
  onHome: () => void;
  children: ReactNode;
}) {
  return (
    <ChunkErrorBoundary label={label} onHome={onHome}>
      <Suspense fallback={<ViewLoading label={label} />}>{children}</Suspense>
    </ChunkErrorBoundary>
  );
}

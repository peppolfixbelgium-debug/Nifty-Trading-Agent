import { useEffect, useState } from "react";
import {
  INSTALL_DISMISSED_KEY,
  isIosSafari,
  isStandalone,
  registerServiceWorker,
  shouldOfferInstall,
  type BeforeInstallPromptEvent
} from "../lib/pwa";

/** Install offer, offline honesty banner, and service-worker update prompt.
 *  One quiet bar at the bottom; never blocks research, always dismissible. */
export default function InstallPrompt() {
  const [deferred, setDeferred] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(() => {
    try {
      const raw = window.localStorage.getItem(INSTALL_DISMISSED_KEY);
      return raw ? Number(raw) : null;
    } catch { return null; }
  });
  const [online, setOnline] = useState(() => navigator.onLine);
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    registerServiceWorker(apply => setApplyUpdate(() => apply));
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferred(event as BeforeInstallPromptEvent);
    };
    const onInstalled = () => { setInstalled(true); setDeferred(null); };
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const dismiss = () => {
    const now = Date.now();
    setDismissedAt(now);
    try { window.localStorage.setItem(INSTALL_DISMISSED_KEY, String(now)); } catch { /* private mode */ }
  };

  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    setDeferred(null);
    if (choice.outcome === "dismissed") dismiss();
  };

  const ios = isIosSafari(navigator.userAgent, navigator.maxTouchPoints);
  const offerInstall = !installed && shouldOfferInstall({
    standalone: isStandalone(window),
    hasDeferredPrompt: !!deferred,
    iosSafari: ios,
    dismissedAt,
    now: Date.now()
  });

  return <>
    {!online && <div className="pwa-bar pwa-bar-offline" role="status">
      <img src="/logo.svg" alt="" width="28" height="28" />
      <p><strong>You are offline.</strong> Market data needs a connection — anything on screen is your last saved snapshot, with its own timestamp. Nothing here is live.</p>
    </div>}
    {online && applyUpdate && <div className="pwa-bar" role="status">
      <img src="/logo.svg" alt="" width="28" height="28" />
      <p><strong>Update ready.</strong> A newer version of Nifty Intelligence is downloaded.</p>
      <button type="button" className="pwa-bar-primary" onClick={applyUpdate}>Refresh to update</button>
      <button type="button" className="pwa-bar-quiet" onClick={() => setApplyUpdate(null)}>Later</button>
    </div>}
    {online && !applyUpdate && offerInstall && <div className="pwa-bar" role="complementary" aria-label="Install Nifty Intelligence">
      <img src="/icons/icon-192.png" alt="" width="36" height="36" />
      {deferred
        ? <p><strong>Install Nifty Intelligence</strong> on this device — full-screen, from your home screen, updates arrive automatically.</p>
        : <p><strong>Add Nifty Intelligence to your home screen:</strong> tap Share, then “Add to Home Screen”.</p>}
      {deferred && <button type="button" className="pwa-bar-primary" onClick={() => void install()}>Install app</button>}
      <button type="button" className="pwa-bar-quiet" onClick={dismiss} aria-label="Dismiss install prompt">Not now</button>
    </div>}
  </>;
}

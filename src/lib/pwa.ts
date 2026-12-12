// PWA helpers: install-prompt state, standalone detection, service-worker
// registration with an explicit update flow. Pure helpers are unit-tested;
// browser wiring stays in the InstallPrompt component.
export const INSTALL_DISMISSED_KEY = "nifty-pwa-install-dismissed-at";
export const INSTALL_DISMISS_DAYS = 30;

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function isStandalone(win: Pick<Window, "matchMedia"> & { navigator: Navigator }): boolean {
  return win.matchMedia("(display-mode: standalone)").matches
    || (win.navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function isIosSafari(userAgent: string, maxTouchPoints = 0): boolean {
  const iosDevice = /iPhone|iPad|iPod/.test(userAgent)
    || (/Macintosh/.test(userAgent) && maxTouchPoints > 1); // iPadOS desktop UA
  return iosDevice && /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);
}

export function installPromptDismissed(dismissedAt: number | null, now: number): boolean {
  if (!dismissedAt || !Number.isFinite(dismissedAt)) return false;
  return now - dismissedAt < INSTALL_DISMISS_DAYS * 24 * 60 * 60 * 1000;
}

export function shouldOfferInstall(input: {
  standalone: boolean;
  hasDeferredPrompt: boolean;
  iosSafari: boolean;
  dismissedAt: number | null;
  now: number;
}): boolean {
  if (input.standalone) return false;
  if (!input.hasDeferredPrompt && !input.iosSafari) return false;
  return !installPromptDismissed(input.dismissedAt, input.now);
}

/** Register the service worker (production only) and report when an update
 *  is waiting, so the UI can offer a refresh instead of a stuck old shell. */
export function registerServiceWorker(onUpdateReady: (applyUpdate: () => void) => void): void {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).then(registration => {
      const notify = (worker: ServiceWorker) => onUpdateReady(() => {
        worker.postMessage({ type: "SKIP_WAITING" });
      });
      if (registration.waiting && navigator.serviceWorker.controller) notify(registration.waiting);
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "installed" && navigator.serviceWorker.controller) notify(installing);
        });
      });
      let reloading = false;
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });
    }).catch(() => undefined); // PWA is progressive enhancement; never break the app
  });
}

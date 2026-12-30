import { inAppBrowser } from './inapp.js';

// Offline support and "install as an app".
//
// - Registers the service worker (generated at build time, see vite.config.js)
//   so the site works offline after the first visit.
// - On Chrome/Edge, shows an "Install app" button when the browser offers it.
// - On iPhone/iPad Safari (which has no install prompt), shows a one-time tip
//   about Share → Add to Home Screen.

const HINT_KEY = 'slide-margins:ios-hint-dismissed';

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
}

function isIOSSafari() {
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac, so also check for a touch screen.
  const iOS = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const otherBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/.test(ua);
  return iOS && !otherBrowser && !inAppBrowser(ua);
}

export function setupInstall() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch((err) => console.warn('Offline mode unavailable:', err));
    });
  }

  if (isStandalone()) return;

  // Chrome / Edge / Android: the browser tells us when installing is possible.
  const btn = document.getElementById('install-btn');
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    btn.hidden = false;
  });
  btn.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    btn.hidden = true;
  });
  window.addEventListener('appinstalled', () => { btn.hidden = true; });

  // iPhone / iPad Safari.
  const hint = document.getElementById('ios-hint');
  let dismissed = false;
  try { dismissed = localStorage.getItem(HINT_KEY) === '1'; } catch { /* ignore */ }
  if (isIOSSafari() && !dismissed) {
    hint.hidden = false;
    document.getElementById('ios-hint-close').addEventListener('click', () => {
      hint.hidden = true;
      try { localStorage.setItem(HINT_KEY, '1'); } catch { /* ignore */ }
    });
  }
}

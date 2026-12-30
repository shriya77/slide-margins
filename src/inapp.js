// Links tapped inside Instagram, TikTok and similar apps open in the app's own
// mini browser, where saving a PDF often fails. Spot that and point people to
// their real browser before they waste time.

const APPS = [
  [/Instagram/i, 'Instagram'],
  [/musical_ly|BytedanceWebview|TikTok/i, 'TikTok'],
  [/FBAN|FBAV|FB_IAB/i, 'Facebook'],
  [/Snapchat/i, 'Snapchat'],
  [/LinkedInApp/i, 'LinkedIn'],
];

/** Name of the app whose built-in browser this is, or null in a normal browser. */
export function inAppBrowser(ua = navigator.userAgent) {
  return APPS.find(([re]) => re.test(ua))?.[1] ?? null;
}

export function setupInAppNotice() {
  const app = inAppBrowser();
  if (!app) return;
  const box = document.getElementById('inapp-notice');
  const copy = document.getElementById('inapp-copy');
  document.getElementById('inapp-name').textContent = app;
  box.hidden = false;

  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(location.origin);
      copy.textContent = 'Copied';
    } catch {
      copy.replaceWith(location.host); // copying is blocked here, so show the address to type
    }
  });
}

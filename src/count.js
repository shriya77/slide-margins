// Counts how many people have made a PDF with their own slides.
// Each browser sends one empty request, once, ever. No ID, file name or
// anything about the PDF goes with it. The sample lecture doesn't count.
//
// Not counting yourself: open the site once with #dontcount on the end.

const KEY = 'slide-margins:counted';

function read() {
  try { return localStorage.getItem(KEY); } catch { return 'unavailable'; } // can't remember, so don't risk double counting
}
function remember(value) {
  try { localStorage.setItem(KEY, value); } catch { /* ignore */ }
}

export function setupCount() {
  if (location.hash === '#dontcount') remember('skip');
}

let sending = false;
export async function countPerson() {
  if (sending || read()) return;
  sending = true;
  try {
    const res = await fetch('/api/made', { method: 'POST' });
    if (res.ok) remember('1');
  } catch { /* offline: try again next time */ } finally {
    sending = false;
  }
}

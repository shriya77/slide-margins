// "Want something added?" form. Sends the message to Shriya's email through
// Web3Forms (https://web3forms.com), so the site still needs no server.
// Only the text the person types is sent, never their PDFs.

// Paste your Web3Forms access key here. It's public by design, so it's fine
// to have it in the site's code. Get one at https://web3forms.com (it's
// emailed to the address you enter there, which is where feedback will go).
const ACCESS_KEY = 'PASTE_YOUR_WEB3FORMS_ACCESS_KEY_HERE';

const ENDPOINT = 'https://api.web3forms.com/submit';
const configured = () => !ACCESS_KEY.startsWith('PASTE_');

export function setupFeedback({ getContext } = {}) {
  const form = document.getElementById('feedback-form');
  if (!form) return;
  const status = document.getElementById('feedback-status');
  const send = document.getElementById('feedback-send');

  const say = (text, isError = false) => {
    status.textContent = text;
    status.classList.toggle('err', isError);
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = new FormData(form);
    const message = String(data.get('message') || '').trim();
    const email = String(data.get('email') || '').trim();

    if (data.get('botcheck')) return; // a bot filled the hidden field
    if (message.length < 3) {
      say('Type a little more first.', true);
      form.message.focus();
      return;
    }
    if (email && !form.email.checkValidity()) {
      say('That email doesn’t look right. Leave it blank if you don’t want a reply.', true);
      form.email.focus();
      return;
    }
    if (!configured()) {
      say('Feedback isn’t set up yet. Check back soon!', true);
      return;
    }
    if (!navigator.onLine) {
      say('You’re offline right now. Try again once you’re connected.', true);
      return;
    }

    send.disabled = true;
    send.textContent = 'Sending…';
    say('');
    try {
      const payload = {
        access_key: ACCESS_KEY,
        subject: 'Slide Margins feedback',
        from_name: 'Slide Margins',
        message,
        // Handy context for reproducing requests; no file names or contents.
        ...(getContext ? { context: getContext() } : {}),
        botcheck: false,
      };
      if (email) payload.email = email; // becomes the reply-to address
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.success === false) throw new Error(json.message || `HTTP ${res.status}`);
      form.reset();
      say('Sent, thank you! 💛');
    } catch (err) {
      console.error('Feedback failed:', err);
      say('That didn’t send. Try again in a minute.', true);
    } finally {
      send.disabled = false;
      send.textContent = 'Send';
    }
  });
}

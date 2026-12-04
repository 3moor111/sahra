// Preload for the hidden lyrics-verification window (see main.js, Better Lyrics
// v2). It forwards the challenge page's Turnstile messages to the main process:
// the page posts to window.parent, which at top level is the page itself, so a
// plain window listener catches them. Nothing here solves the challenge — the
// widget does that itself.
const { ipcRenderer } = require('electron');

window.addEventListener('message', (e) => {
  const d = e && e.data;
  if (d && typeof d.type === 'string' && d.type.indexOf('turnstile-') === 0) {
    ipcRenderer.send('lyrics:turnstile', d);
  }
});

// The widget reads this before it renders: when Cloudflare wants an interaction,
// the main process is told so it can show the window. (Best effort — the
// callback lives in the page's own world, so if it never arrives the window is
// still shown 15 s after the page loads.)
window.ytmTurnstileInteractive = function () {
  ipcRenderer.send('lyrics:turnstile', { type: 'turnstile-interactive' });
};
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.cf-turnstile').forEach((el) => {
    if (!el.getAttribute('data-before-interactive-callback')) {
      el.setAttribute('data-before-interactive-callback', 'ytmTurnstileInteractive');
    }
  });
});

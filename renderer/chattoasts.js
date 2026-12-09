/* Chat notification toasts: a small stack (up to 3) so rapid messages don't overwrite each other,
 * and unique system-notification tags so the OS doesn't collapse them into one.
 *
 * The stack lives in #chatToasts. Normally it is a child of <body> (fixed, bottom centre, so it
 * shows on any screen). While the player is fullscreen (Sahra's vfull size or a site's own
 * fullscreen) it moves inside .player, so it stays visible over the picture; it moves back when
 * fullscreen ends. The app never calls requestFullscreen — both fullscreen paths are CSS classes
 * on #s-player — so this reparenting is what keeps the toasts over the picture. */

const CHAT_TOAST_MAX = 3;
const CHAT_TOAST_MS = 4000;
const CHAT_QUEUE_MAX = 5; // chat messages held while reconnecting

/** Unique tag per message: the OS groups notifications by tag, so one fixed tag collapses them. */
function chatTag(n, now) { return `sahra-chat-${now}-${n}`; }

/** Ask for Notification permission only when it is still undecided and we haven't asked this session. */
function shouldAskNotification(permission, askedThisSession) {
  return permission === 'default' && !askedThisSession;
}

/** Keep an array at most `cap` long, dropping the oldest first. Returns the array. */
function pushCapped(arr, item, cap) {
  arr.push(item);
  while (arr.length > cap) arr.shift();
  return arr;
}

/** Pure stack (no DOM): what is showing, in arrival order. The DOM layer mirrors it. */
class ChatToastStack {
  constructor() { this.items = []; this.nextId = 1; }
  push(text) {
    const item = { id: this.nextId++, text };
    pushCapped(this.items, item, CHAT_TOAST_MAX);
    return item;
  }
  dismiss(id) { this.items = this.items.filter((x) => x.id !== id); }
  clear() { this.items = []; }
}

/* ---------- DOM layer ---------- */
const ChatToasts = {
  stack: new ChatToastStack(),
  timers: new Map(), // toast id -> timeout
  _observed: false,

  ensure() {
    if (typeof document === 'undefined') return null;
    let box = document.getElementById('chatToasts');
    if (!box) {
      box = document.createElement('div');
      box.id = 'chatToasts';
      document.body.append(box);
    }
    if (!this._observed) {
      this._observed = true;
      const p = document.getElementById('s-player');
      if (p && typeof MutationObserver !== 'undefined') {
        new MutationObserver(() => this.syncPlace()).observe(p, { attributes: true, attributeFilter: ['class'] });
      }
    }
    this.syncPlace();
    return box;
  },

  /** Fullscreen here is a CSS size on #s-player (vfull or a site's own fullscreen), not the
   * Fullscreen API. The stack moves inside .player while either is active. */
  isFullscreen() {
    const p = typeof document !== 'undefined' && document.getElementById('s-player');
    return !!(p && (p.classList.contains('vfull') || p.classList.contains('site-full')));
  },

  syncPlace() {
    const box = typeof document !== 'undefined' && document.getElementById('chatToasts');
    if (!box) return;
    if (this.isFullscreen()) {
      const host = document.querySelector('#s-player .player');
      if (host && box.parentElement !== host) { box.classList.add('in-player'); host.append(box); }
    } else if (box.parentElement !== document.body) {
      box.classList.remove('in-player');
      document.body.append(box);
    }
  },

  show(text, onOpen) {
    const box = this.ensure();
    if (!box) return;
    const item = this.stack.push(text);
    const node = document.createElement('div');
    node.className = 'chat-toast';
    node.dataset.tid = String(item.id);
    node.setAttribute('role', 'status');
    node.append(document.createTextNode(text));
    const act = document.createElement('button');
    act.className = 'toast-action';
    act.type = 'button';
    act.textContent = typeof t === 'function' ? t('chat.open') : 'Open chat';
    node.append(act);
    const close = () => this.dismiss(item.id);
    act.addEventListener('click', (e) => { e.stopPropagation(); close(); if (onOpen) onOpen(); });
    node.addEventListener('click', () => { close(); if (onOpen) onOpen(); });
    box.append(node);
    this.timers.set(item.id, setTimeout(() => this.dismiss(item.id), CHAT_TOAST_MS));
    // The stack evicted an older toast: remove its element and timer too.
    while (box.children.length > CHAT_TOAST_MAX) {
      const old = box.firstElementChild;
      if (!old) break;
      const id = Number(old.dataset.tid || 0);
      if (id) { this.clearTimer(id); this.stack.dismiss(id); }
      old.remove();
    }
    this.syncPlace();
  },

  clearTimer(id) { const t = this.timers.get(id); if (t) clearTimeout(t); this.timers.delete(id); },

  dismiss(id) {
    this.stack.dismiss(id);
    this.clearTimer(id);
    const box = typeof document !== 'undefined' && document.getElementById('chatToasts');
    const node = box && box.querySelector(`[data-tid="${id}"]`);
    if (node) node.remove();
  },
};

if (typeof module !== 'undefined' && module.exports) module.exports = { ChatToastStack, chatTag, shouldAskNotification, pushCapped, CHAT_TOAST_MAX, CHAT_TOAST_MS, CHAT_QUEUE_MAX };

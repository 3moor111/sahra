/* Small helpers shared by all renderer scripts. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'style' && typeof v === 'object') Object.assign(n.style, v);
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) n.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined) n.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return n;
}

let toastTimer;
function toast(msg, ms = 2600) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

const DEFAULT_SERVER = 'wss://sahra-rooms.onrender.com';

const settings = {
  get() {
    let s = {};
    try { s = JSON.parse(localStorage.getItem('sahra.settings') || '{}'); } catch {}
    return { name: 'Guest', server: DEFAULT_SERVER, turn: '', liveFmt: 'm3u8', ...s };
  },
  set(patch) {
    const s = { ...this.get(), ...patch };
    try { localStorage.setItem('sahra.settings', JSON.stringify(s)); } catch {}
    return s;
  },
};

function hostOf(url) {
  try { return new URL(url).host.toLowerCase(); } catch { return ''; }
}

function fmtDate(unix) {
  if (!unix || unix === 'null') return 'Unlimited';
  return new Date(Number(unix) * 1000).toLocaleDateString();
}

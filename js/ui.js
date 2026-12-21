// Small helpers shared by all screens.
export const $ = (s, root = document) => root.querySelector(s);
export const $$ = (s, root = document) => [...root.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const fmt = (n, d = 1) => (n == null || Number.isNaN(n) ? '–' : Number(n).toFixed(d));
export const int = (n) => (n == null || Number.isNaN(n) ? '–' : Math.round(n).toLocaleString('en-US'));
export const signed = (n, d) => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(d);
// Accepts "1.5" and "1,5"; empty or invalid gives null.
export const num = (v) => {
  const t = String(v ?? '').trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const EST = '<span class="tag est">estimate</span>';
export const JC = '<span class="tag jc">judgment call</span>';

let toastTimer;
export function toast(msg, bad = false) {
  const t = $('#toast');
  t.textContent = msg;
  t.className = 'toast show' + (bad ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = 'toast'), 2800);
}

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const a = document.createElement('textarea');
    a.value = text;
    document.body.append(a);
    a.select();
    document.execCommand('copy');
    a.remove();
  }
}

// One horizontal progress bar. `value` over `max` is drawn full; the text says by how much.
export function meter({ label, value, max, text, cls = '', mark = null }) {
  const pct = max ? Math.min(100, Math.max(0, (value / max) * 100)) : 0;
  return `<div class="meter ${cls}"><div class="mhead"><span>${label}</span><span class="mval">${text}</span></div>
    <div class="track"><i style="width:${pct.toFixed(1)}%"></i>${mark != null ? `<em style="left:${Math.min(100, (mark / max) * 100).toFixed(1)}%"></em>` : ''}</div></div>`;
}

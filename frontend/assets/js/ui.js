export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const LBL = { AVAILABLE: 'Available', RESERVED: 'Reserved', UNDER_MAINTENANCE: 'Under maintenance', OUT_OF_SERVICE: 'Out of service' };
export function toast(msg, bad) {
  const t = document.getElementById('toast'); if (!t) return;
  t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
  clearTimeout(toast.h); toast.h = setTimeout(() => { t.hidden = true; }, 5000);
}
export function readPositiveIntParam(name) {
  const raw = new URLSearchParams(location.search).get(name);
  if (!raw || !/^\d+$/.test(raw.trim())) return null;
  const num = Number(raw.trim());
  return Number.isSafeInteger(num) && num > 0 ? num : null;
}

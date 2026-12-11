const pad = (n: number) => String(n).padStart(2, '0');

export function fmtDate(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

export function fmtShortDate(ts: number) {
  const d = new Date(ts);
  const w = '日月火水木金土'[d.getDay()];
  return `${d.getMonth() + 1}/${d.getDate()}(${w})`;
}

export function fmtTime(ts: number) {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** YYYY-MM-DD（ローカル時刻） */
export function isoDay(ts: number) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function dayToTs(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).getTime();
}

export function fmtKg(w?: number) {
  if (w === undefined || Number.isNaN(w)) return '—';
  return `${Math.round(w * 100) / 100}`;
}

export function fmtSec(sec: number) {
  const s = Math.max(0, Math.ceil(sec));
  return `${Math.floor(s / 60)}:${pad(s % 60)}`;
}

export function daysBetween(a: number, b: number) {
  return Math.floor((dayToTs(isoDay(b)) - dayToTs(isoDay(a))) / 86400000);
}

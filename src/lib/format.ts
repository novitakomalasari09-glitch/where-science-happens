/** Indonesian (id-ID) formatting, safe on server and client. A fixed time zone keeps SSR and browser output equal. */

const numberFmt = new Intl.NumberFormat("id-ID");
const percentFmt = new Intl.NumberFormat("id-ID", { style: "percent", maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Asia/Jakarta",
});

/** 1234567 -> "1.234.567" */
export function formatNumberId(n: number): string {
  return numberFmt.format(n);
}

/** 0.723 -> "72,3%" */
export function formatPercentId(share: number): string {
  return percentFmt.format(share);
}

/** ISO time -> "10 Desember 2026" */
export function formatDateId(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : dateFmt.format(d);
}

const compactFmt = new Intl.NumberFormat("id-ID", { notation: "compact", maximumFractionDigits: 1 });

/** 12500 -> "12,5 rb", 1200000 -> "1,2 jt" (legend ticks). */
export function formatCompactId(n: number): string {
  return compactFmt.format(n);
}

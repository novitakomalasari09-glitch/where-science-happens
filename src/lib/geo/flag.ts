/** Emoji flag from an ISO 3166-1 alpha-2 code via regional indicator symbols (no fetch, no images). */
export function flagEmoji(iso2: string): string {
  const code = iso2.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) return "";
  const base = 0x1f1e6 - 65; // regional indicator "A" minus "A"
  return String.fromCodePoint(base + code.charCodeAt(0), base + code.charCodeAt(1));
}

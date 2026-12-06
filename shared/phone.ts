/** Digits only, without a leading US "1": "(555) 123-4567" → "5551234567". */
export function phoneDigits(s: string): string {
  const d = s.replace(/\D/g, "");
  return d.length === 11 && d.startsWith("1") ? d.slice(1) : d;
}

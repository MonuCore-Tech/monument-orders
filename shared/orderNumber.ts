// Order numbers look like 2027-0001 and restart at 0001 each year, in the
// shop's own timezone (the server runs on UTC).

function partsInTimezone(date: Date, tz: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { year: get("year"), month: get("month"), day: get("day") };
}

export function yearInTimezone(date: Date, tz: string): number {
  return Number(partsInTimezone(date, tz).year);
}

/** Today's date as YYYY-MM-DD in the given timezone. */
export function todayInTimezone(date: Date, tz: string): string {
  const p = partsInTimezone(date, tz);
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatOrderNumber(year: number, n: number): string {
  return `${year}-${String(n).padStart(4, "0")}`;
}

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function isIsoDate(s: unknown): s is string {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

// Money is always whole cents (integers). Never use floats for money.

/** "1,250.50", "$1250.5", "1250" → cents. Returns null for anything else. */
export function parseDollars(input: string): number | null {
  const s = input.trim().replace(/^\$/, "").replace(/,/g, "");
  const m = /^(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const dollars = Number(m[1]);
  const cents = Number((m[2] ?? "").padEnd(2, "0"));
  const total = dollars * 100 + cents;
  return Number.isSafeInteger(total) ? total : null;
}

export function formatCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(Math.round(cents));
  const dollars = Math.floor(abs / 100).toLocaleString("en-US");
  return `${sign}$${dollars}.${String(abs % 100).padStart(2, "0")}`;
}

/** Cents → "1250.50" for putting back into an input box. */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

export type PaymentLike = { amount_cents: number; voided_at: string | null };

export function paidCents(payments: PaymentLike[]): number {
  return payments.reduce((sum, p) => (p.voided_at ? sum : sum + p.amount_cents), 0);
}

/** Total minus payments that haven't been voided. Negative means a credit. */
export function balanceCents(totalCents: number, payments: PaymentLike[]): number {
  return totalCents - paidCents(payments);
}

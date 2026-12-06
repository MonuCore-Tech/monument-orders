export const PRODUCT_TYPES = [
  "Upright",
  "Slant",
  "Flat marker",
  "Bevel",
  "Bench",
  "Vase",
  "Final date / Inscription",
  "Other",
] as const;

export const APPROVAL_LABELS = {
  not_needed: "Not Needed",
  pending: "Pending",
  approved: "Approved",
} as const;
export type Approval = keyof typeof APPROVAL_LABELS;

export const PAYMENT_METHOD_LABELS = {
  cash: "Cash",
  check: "Check",
  card: "Card",
  other: "Other",
} as const;
export type PaymentMethod = keyof typeof PAYMENT_METHOD_LABELS;

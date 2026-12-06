import { describe, expect, it } from "vitest";
import { APPROVAL_LABELS, PAYMENT_METHOD_LABELS, PRODUCT_TYPES } from "../shared/labels";
import { balanceCents, formatCents, parseDollars } from "../shared/money";
import { formatOrderNumber, todayInTimezone, yearInTimezone } from "../shared/orderNumber";
import { phoneDigits } from "../shared/phone";
import { STATUSES, statusLabel } from "../shared/statuses";

describe("money", () => {
  it("balance hits zero when deposit and final payment cover the total", () => {
    expect(
      balanceCents(500000, [
        { amount_cents: 100000, voided_at: null },
        { amount_cents: 400000, voided_at: null },
      ]),
    ).toBe(0);
  });
  it("voided payments do not count", () => {
    expect(
      balanceCents(500000, [
        { amount_cents: 100000, voided_at: null },
        { amount_cents: 400000, voided_at: "2026-12-06T10:00:00Z" },
      ]),
    ).toBe(400000);
  });
  it("overpayment gives a negative balance (a credit)", () => {
    expect(balanceCents(1000, [{ amount_cents: 1500, voided_at: null }])).toBe(-500);
  });
  it("parses dollar amounts the way people type them", () => {
    expect(parseDollars("1,250.50")).toBe(125050);
    expect(parseDollars("$1250.5")).toBe(125050);
    expect(parseDollars("1250")).toBe(125000);
    expect(parseDollars(" 0.07 ")).toBe(7);
    expect(parseDollars("abc")).toBeNull();
    expect(parseDollars("")).toBeNull();
    expect(parseDollars("1.234")).toBeNull();
    expect(parseDollars("-5")).toBeNull();
  });
  it("formats cents as dollars", () => {
    expect(formatCents(125050)).toBe("$1,250.50");
    expect(formatCents(0)).toBe("$0.00");
    expect(formatCents(-500)).toBe("-$5.00");
  });
});

describe("phone", () => {
  it("compares digits only", () => {
    const a = phoneDigits("(555) 123-4567");
    expect(a).toBe("5551234567");
    expect(phoneDigits("555.123.4567")).toBe(a);
    expect(phoneDigits("+1 555 123 4567")).toBe(a);
    expect(phoneDigits("5551234567")).toBe(a);
  });
});

describe("order numbers", () => {
  it("uses the shop's timezone for the year (Dec 31, 8 pm in Chicago)", () => {
    expect(yearInTimezone(new Date("2027-01-01T02:00:00Z"), "America/Chicago")).toBe(2026);
    expect(yearInTimezone(new Date("2027-01-01T02:00:00Z"), "UTC")).toBe(2027);
  });
  it("formats as YYYY-NNNN", () => {
    expect(formatOrderNumber(2027, 1)).toBe("2027-0001");
    expect(formatOrderNumber(2027, 9999)).toBe("2027-9999");
    expect(formatOrderNumber(2027, 12345)).toBe("2027-12345");
  });
  it("gives today's date in the shop's timezone", () => {
    expect(todayInTimezone(new Date("2027-01-01T02:00:00Z"), "America/Chicago")).toBe("2026-12-31");
  });
});

describe("statuses and labels", () => {
  it("has the shop's statuses in order", () => {
    expect(STATUSES.map((s) => s.label)).toEqual([
      "New", "Design", "Proof Sent", "Proof Approved", "Stone Ordered",
      "In Production", "Ready to Set", "Installed", "Complete",
    ]);
    expect(STATUSES.map((s) => s.key)).toEqual([
      "new", "design", "proof_sent", "proof_approved", "stone_ordered",
      "in_production", "ready_to_set", "installed", "complete",
    ]);
    expect(STATUSES.filter((s) => !s.open).map((s) => s.key)).toEqual(["complete"]);
  });
  it("shows unknown status keys as-is so renamed statuses never vanish", () => {
    expect(statusLabel("gone")).toBe("gone");
    expect(statusLabel("proof_sent")).toBe("Proof Sent");
  });
  it("has the exact product types, approvals and payment methods", () => {
    expect(PRODUCT_TYPES).toEqual([
      "Upright", "Slant", "Flat marker", "Bevel", "Bench", "Vase", "Final date / Inscription", "Other",
    ]);
    expect(APPROVAL_LABELS).toEqual({ not_needed: "Not Needed", pending: "Pending", approved: "Approved" });
    expect(PAYMENT_METHOD_LABELS).toEqual({ cash: "Cash", check: "Check", card: "Card", other: "Other" });
  });
});

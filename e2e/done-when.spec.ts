import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

// The spec's "done when" path, against a brand-new local install started with
// `npm start` (see e2e/serve-fresh-copy.mjs). No .dev.vars existed, so
// `npm start` made up the setup code and saved it; we read it from there.

const APP_DIR = join(tmpdir(), "monument-orders-e2e");
const OWNER = { name: "Pat Owner", email: "owner@example.com", password: "owner-pass-123" };
const STAFF = { name: "Sam Staff", email: "staff@example.com", password: "staff-pass-123" };

function setupCode(): string {
  const m = /^SETUP_CODE=(.+)$/m.exec(readFileSync(join(APP_DIR, ".dev.vars"), "utf8"));
  if (!m) throw new Error("npm start didn't write a setup code");
  return m[1].trim();
}

async function logIn(page: Page, email: string, password: string) {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
}

test.describe.configure({ mode: "serial" });

test("done when: setup, customer, order through every status, paid to $0, staff can't manage users", async ({ page }) => {
  // 1. First run sends you to setup.
  await page.goto("/");
  await expect(page).toHaveURL(/\/setup$/);
  await page.getByLabel("Setup code").fill(setupCode());
  await page.getByLabel("Shop name").fill("Sample Memorials");
  await page.getByLabel("Shop timezone").selectOption("America/Chicago");
  await page.getByLabel("Your name").fill(OWNER.name);
  await page.getByLabel("Your email").fill(OWNER.email);
  await page.getByLabel("Password").fill(OWNER.password);
  await page.getByRole("button", { name: "Set up my shop" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Sample Memorials" })).toBeVisible();

  // Setup is gone for good.
  await page.goto("/setup");
  await expect(page).toHaveURL(/\/$/);

  // 2. Add a customer with the deceased and cemetery.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Customers" }).click();
  await page.getByRole("link", { name: "Add customer" }).first().click();
  await page.getByLabel("Name").first().fill("Mary Sample");
  await page.getByLabel("Phone").fill("(555) 010-1234");
  const person = page.locator("fieldset.person").first();
  await person.getByLabel("Name").fill("John Sample");
  await person.getByLabel("Died").fill("2026-11-20");
  await person.getByLabel("Cemetery", { exact: true }).fill("Hillside Cemetery");
  await person.getByLabel("Section / lot").fill("B-12");
  await page.getByRole("button", { name: "Save customer" }).click();
  await expect(page.getByRole("heading", { name: "Mary Sample" })).toBeVisible();
  await expect(page.getByText("Hillside Cemetery")).toBeVisible();

  // Edit the customer: change the phone and the section/lot.
  await page.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Phone").fill("(555) 010-1299");
  await page.locator("fieldset.person").first().getByLabel("Section / lot").fill("B-21");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByRole("link", { name: "(555) 010-1299" })).toBeVisible();
  await expect(page.getByText("Section/lot B-21")).toBeVisible();

  // Phone search ignores punctuation.
  await page.goto("/customers");
  await page.getByLabel("Search customers").fill("555.010.1299");
  await expect(page.getByRole("link", { name: /Mary Sample/ })).toBeVisible();
  await page.getByRole("link", { name: /Mary Sample/ }).click();

  // 3. Create an order for $5,000.
  await page.getByRole("link", { name: "New order for Mary Sample" }).last().click();
  await page.getByLabel("Product").selectOption("Upright");
  await page.getByLabel("Granite color").fill("Jet Black");
  await page.getByLabel("Total price").fill("5,000");
  await page.getByLabel("Inscription and design notes").fill("JOHN SAMPLE\nBeloved father");
  await page.getByRole("button", { name: "Save order" }).click();
  await expect(page.getByRole("heading", { name: /^Order \d{4}-0001$/ })).toBeVisible();
  const orderUrl = page.url();
  const number = (await page.getByRole("heading", { name: /^Order / }).textContent())!.replace("Order ", "");

  // 4a. Move through the first statuses from the orders-list dropdown.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Orders" }).click();
  const rowSelect = page.getByLabel(`Status of order ${number}`);
  for (const label of ["Design", "Proof Sent", "Proof Approved", "Stone Ordered"]) {
    await rowSelect.selectOption({ label });
    await expect(page.getByText("Saved")).toBeVisible();
    await page.reload();
    await expect(page.getByLabel(`Status of order ${number}`)).toHaveValue(
      { Design: "design", "Proof Sent": "proof_sent", "Proof Approved": "proof_approved", "Stone Ordered": "stone_ordered" }[label]!,
    );
  }

  // Proof Sent showed on the dashboard while it was out? Check the board works.
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Stone Ordered/ })).toBeVisible();

  // 4b. The rest from the order page.
  await page.goto(orderUrl);
  const status = page.locator("#order-status");
  for (const label of ["In Production", "Ready to Set", "Installed", "Complete"]) {
    await status.selectOption({ label });
    await expect(page.locator(".activity li").first()).toContainText(`→ ${label}`);
  }
  for (const label of ["Design", "Proof Sent", "Proof Approved", "Stone Ordered", "In Production", "Ready to Set", "Installed", "Complete"]) {
    await expect(page.locator(".activity")).toContainText(`→ ${label}`);
  }

  // Edit order details: only the changed field is saved and logged.
  await page.getByRole("button", { name: "Edit details" }).click();
  await page.getByLabel("Granite color").fill("India Red");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page.locator(".activity li").first()).toContainText("Granite color: Jet Black → India Red");
  await expect(page.locator(".activity")).not.toContainText("Total price:");

  // 5. $1,000 deposit, then the rest.
  await page.getByLabel("Amount").fill("1,000");
  await expect(page.getByLabel("This is the deposit")).toBeChecked();
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByTestId("balance")).toHaveText("$4,000.00");
  await page.getByLabel("Amount").fill("4000");
  await page.getByLabel("Paid by").selectOption("card");
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByTestId("balance")).toHaveText("$0.00");
  await expect(page.getByText("Paid in full", { exact: true })).toBeVisible();

  // 6. Add a staff member.
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Users" }).click();
  await page.getByLabel("Name").fill(STAFF.name);
  await page.getByLabel("Email").fill(STAFF.email);
  await page.getByLabel("Starting password").fill(STAFF.password);
  await page.getByRole("button", { name: "Add staff" }).click();
  await expect(page.getByText(STAFF.email)).toBeVisible();

  // 7. Log in as staff: no Users in the menu, and the page itself refuses.
  await page.getByRole("button", { name: "Log out" }).click();
  await logIn(page, STAFF.email, STAFF.password);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Orders" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Users" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Backup" })).toHaveCount(0);
  await page.goto("/users");
  await expect(page.getByText("Only the owner can manage users")).toBeVisible();
  const res = await page.request.get("/api/users");
  expect(res.status()).toBe(403);
});

test("phone: the dashboard fits a 375px screen with no sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await logIn(page, OWNER.email, OWNER.password);
  await expect(page.getByRole("heading", { name: "Balance Due" })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  for (const path of ["/orders", "/customers"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(o, path).toBeLessThanOrEqual(0);
  }
});

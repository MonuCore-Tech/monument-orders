# Monument Orders Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A free, open-source order tracker for one monument shop that deploys to a shop's free Cloudflare account with one button, or runs on one shop PC with one command.

**Architecture:** One Cloudflare Worker. A Vite-built React single-page app is served as Workers static assets; a Hono API lives under `/api/*` in the same Worker. Data in D1 via Drizzle (SQLite dialect); uploads in R2. Locally the same Worker runs on Cloudflare's local runtime (`wrangler dev`) persisting to `./data`.

**Tech Stack:** TypeScript, React 19, React Router, Vite + `@cloudflare/vite-plugin`, Hono, Drizzle ORM + drizzle-kit (D1), Wrangler, Vitest + `@cloudflare/vitest-pool-workers`, Playwright (end-to-end), ESLint.

**Spec:** `docs/superpowers/specs/2026-12-06-monument-orders-design.md`. Read it before Task 1; it wins where this plan is silent.

## Global Constraints

- No Docker anywhere (code, docs, scripts, suggestions).
- No Next.js, no Prisma.
- Must fit Cloudflare's free plan: Worker bundle under 3 MB compressed; keep per-request CPU small (no heavy libraries on the server).
- No third-party brand names in the repo (none of the owner's other business or product names, and no other monument software names). snickurz.com link allowed in README only.
- MIT license. Demo data clearly fake: "Sample" surnames, 555-01xx phone numbers, example.com emails.
- Money stored as integer cents. Never floats.
- Shop language in every UI string: "Balance Due", "Proof Sent", "Ready to Set". Never "record", "entity", "sync", "CRUD".
- Product types, exactly: Upright, Slant, Flat marker, Bevel, Bench, Vase, Final date / Inscription, Other.
- Statuses, exactly, in order: New, Design, Proof Sent, Proof Approved, Stone Ordered, In Production, Ready to Set, Installed, Complete. Stored by stable key, shown by label.
- Cemetery approval: Not Needed / Pending / Approved. Payment methods: Cash, Check, Card, Other.
- Order number `YYYY-NNNN`, per-year counter in the shop's timezone, never reused.
- Migrations must never lose data.
- Runs on Windows and macOS for the local install (no native Node modules in the app's runtime dependencies).
- Node LTS (22.x) is the supported runtime: `"engines": { "node": ">=22" }` in package.json; build and time the install on Node 22, not newer.

## Review Focus

1. Two people create orders at the same moment → both get distinct, consecutive numbers (counter update is atomic in one D1 batch). Test in Task 5.
2. Order created Dec 31, 8 pm in America/Chicago → gets that year's number, not next year's. Test in Task 3.
3. Payment entered wrong then voided → balance excludes it, log shows the void, totals on dashboard agree. Test in Task 5.
4. Staff calls an Owner-only API directly (not through the menu) → 403. Test in Task 4.
5. A disabled staff member with a still-open session → next request is rejected. Test in Task 4.

---

### Task 1: Project skeleton that builds, tests and runs

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `wrangler.jsonc`, `.dev.vars.example`, `eslint.config.js`, `vitest.config.ts`, `worker/index.ts`, `src/main.tsx`, `src/App.tsx`, `index.html`, `LICENSE`, `.gitignore`, `version.json`
- Test: `test/health.test.ts`

**Interfaces:**
- Produces (everything that needs the original repo name reads `repo` from `version.json`, never hard-codes it): `worker/index.ts` exports default Hono app typed `Hono<{ Bindings: Env }>` with `Env = { DB: D1Database; FILES: R2Bucket; SETUP_CODE: string; ASSETS: Fetcher }`. All API routes mount under `/api`. `version.json` = `{ "version": "0.1.0", "repo": "<owner>/monument-orders" }` (repo placeholder filled when the repo exists).
- npm scripts (exact names): `dev`, `start` (local install: `scripts/start-local.mjs` — on first run, if `.dev.vars` has no `SETUP_CODE`, generate a readable code (e.g. three words + number), write it to `.dev.vars`, and print it in a box with "Write this down"; then build, apply local migrations, `wrangler dev --ip 0.0.0.0 --port 8787 --persist-to data`, and print the LAN address), `build`, `deploy` (Task 12 fills it), `test`, `test:e2e`, `typecheck`, `lint`, `seed`, `backup:local`, `update`.
- `wrangler.jsonc`: bindings `DB` (d1, `migrations_dir: "drizzle"`), `FILES` (r2), assets with `not_found_handling: "single-page-application"` and `run_worker_first: ["/api/*"]`.
- `.dev.vars.example` contains `SETUP_CODE=` with a comment; the Deploy to Cloudflare button prompts for it.

- [ ] Step 1: Write `test/health.test.ts`: `GET /api/health` returns 200 and `{ ok: true, version: "0.1.0" }`.
- [ ] Step 2: Run `npm test` → FAIL (no route).
- [ ] Step 3: Add the route and skeleton files; `src/App.tsx` renders "Monument Orders".
- [ ] Step 4: Run `npm test`, `npm run typecheck`, `npm run lint`, `npm run build` → all pass. Run `npx wrangler deploy --dry-run --outdir .dryrun` and confirm the reported gzip size is under 3 MB.
- [ ] Step 5: Commit `chore: project skeleton`.

### Task 2: Database schema and migration safety

**Files:**
- Create: `worker/db/schema.ts`, `drizzle.config.ts`, `drizzle/0000_*.sql`, `worker/db/client.ts`
- Test: `test/migrations.test.ts`

**Interfaces:**
- Produces tables (Drizzle names → columns; all ids are text UUIDs unless noted; timestamps are ISO text; `deleted_at` nullable for soft delete):
  - `shop`: id (always `"shop"`), name, timezone, created_at
  - `users`: id, name, email (unique, lowercased), role (`owner`|`staff`), password_hash, password_salt, password_iterations (int), disabled (int 0/1), created_at
  - `sessions`: id (random 32-byte hex token), user_id, expires_at
  - `login_attempts`: email, failed_count, locked_until
  - `customers`: id, name, phone, phone_digits, email, address, notes, created_at, deleted_at
  - `deceased`: id, customer_id, name, birth_date, death_date, cemetery_name, cemetery_city, cemetery_section_lot
  - `order_counters`: year (int pk), last_number (int)
  - `orders`: id, number (unique text), customer_id, deceased_id (nullable), order_date, salesperson_id, product_type, granite_color, size, design_notes, status (key), cemetery_approval (`not_needed`|`pending`|`approved`), total_cents (int), created_at, updated_at, deleted_at
  - `payments`: id, order_id, paid_on, amount_cents (int), method (`cash`|`check`|`card`|`other`), is_deposit (int), voided_at, voided_by
  - `attachments`: id, order_id, r2_key, filename, content_type, size_bytes, uploaded_by, created_at, deleted_at
  - `activity`: id, order_id, user_id, at, kind (`created`|`field`|`status`|`payment`|`payment_void`|`approval`|`attachment`|`note`|`deleted`|`restored`), field, old_value, new_value, note
- `getDb(env: Env)` in `worker/db/client.ts` returns the Drizzle D1 instance.

- [ ] Step 1: Write `test/migrations.test.ts`: applies every file in `drizzle/` in order to a fresh D1, inserts one row per table, re-applies nothing new, and asserts row counts unchanged; also asserts no migration file contains `DROP TABLE` unless the same file contains an `INSERT INTO ... SELECT` copying from it.
- [ ] Step 2: Run → FAIL.
- [ ] Step 3: Write schema, run `npx drizzle-kit generate`.
- [ ] Step 4: Run `npm test` → PASS.
- [ ] Step 5: Commit `feat: database schema`.

### Task 3: Shop rules (pure functions)

**Files:**
- Create: `shared/statuses.ts`, `shared/money.ts`, `shared/phone.ts`, `shared/orderNumber.ts`, `shared/labels.ts`
- Test: `test/shared.test.ts`

**Interfaces:**
- `shared/statuses.ts`: `export const STATUSES: { key: string; label: string; color: string; open: boolean }[]` in the spec's order (`complete` has `open: false`). Keys: `new, design, proof_sent, proof_approved, stone_ordered, in_production, ready_to_set, installed, complete`. Header comment explains how to edit (this is the file the README points to). `statusLabel(key: string): string` returns the label, or the key itself for unknown keys (renamed/removed statuses must still display).
- `shared/money.ts`: `parseDollars(input: string): number | null` (accepts `"1,250.50"`, `"$1250.5"`, `"1250"`; returns cents), `formatCents(cents: number): string` (`"$1,250.50"`, negatives as `"-$5.00"`), `balanceCents(totalCents: number, payments: {amount_cents: number; voided_at: string | null}[]): number`.
- `shared/phone.ts`: `phoneDigits(s: string): string` strips non-digits and a leading `1` when 11 digits.
- `shared/orderNumber.ts`: `yearInTimezone(date: Date, tz: string): number`, `formatOrderNumber(year: number, n: number): string` → `"2027-0001"`; n ≥ 10000 prints all digits.
- `shared/labels.ts`: `PRODUCT_TYPES`, `APPROVAL_LABELS`, `PAYMENT_METHOD_LABELS` with the exact strings from Global Constraints.

- [ ] Step 1: Tests: `balanceCents(500000, [{amount_cents:100000,voided_at:null},{amount_cents:400000,voided_at:null}]) === 0`; voided payment excluded; overpayment gives negative; `parseDollars("1,250.50") === 125050`, `parseDollars("abc") === null`; `phoneDigits("(555) 123-4567") === phoneDigits("555.123.4567") === phoneDigits("+1 555 123 4567") === "5551234567"`; `yearInTimezone(new Date("2027-01-01T02:00:00Z"), "America/Chicago") === 2026`; `formatOrderNumber(2027, 1) === "2027-0001"`; `statusLabel("gone") === "gone"`; `STATUSES.map(s=>s.label)` equals the spec list.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS. Step 5: Commit `feat: shop rules`.

### Task 4: Setup, login, sessions, roles, users

**Files:**
- Create: `worker/auth/password.ts`, `worker/auth/session.ts`, `worker/routes/auth.ts`, `worker/routes/users.ts`, `worker/middleware.ts`
- Test: `test/auth.test.ts`, `test/users.test.ts`

**Interfaces:**
- `hashPassword(pw: string, iterations?: number): Promise<{hash: string; salt: string; iterations: number}>`, `verifyPassword(pw, hash, salt, iterations): Promise<boolean>` using Web Crypto PBKDF2-SHA256, 16-byte salt. Export `PBKDF2_ITERATIONS`; pick the value by measuring in `wrangler dev` (target under ~8 ms CPU; document the measured value in a comment). Never above 100000.
- Middleware: `requireUser` (reads `mo_session` cookie, rejects missing/expired session or `disabled` user with 401), `requireOwner` (403 for staff). Cookie: HttpOnly, SameSite=Lax, Path=/, `Secure` when request URL is https, 30-day expiry.
- Routes:
  - `GET /api/setup/status` → `{ needsSetup: boolean }`
  - `POST /api/setup` `{ setupCode, shopName, timezone, name, email, password }` → creates shop + owner, logs in. 409 if any user exists. 403 if setupCode ≠ `env.SETUP_CODE` (constant-time compare). 500 with a clear message if `SETUP_CODE` is unset.
  - `POST /api/login` `{ email, password }`; lockout: 10 failures → `locked_until = now + 15 min`, 429 with message "Too many tries. Try again in 15 minutes."
  - `POST /api/logout`, `GET /api/me` → `{ id, name, email, role, shop: { name, timezone } }`
  - `POST /api/reset-owner` `{ setupCode, email, password }` → resets the owner's password, clears lockout.
  - Owner only: `GET /api/users`, `POST /api/users` `{name,email,password,role:"staff"}`, `PATCH /api/users/:id` `{ name?, disabled?, password? }`. Owner cannot disable themselves. Disabling deletes that user's sessions.
  - Password rule: at least 8 characters.

- [ ] Step 1: Tests: setup works once then 409; wrong setup code 403; login wrong password ×10 → 11th attempt (even correct) 429; staff `GET /api/users` → 403 and `POST /api/users` → 403; disabled staff with existing cookie → 401 on `/api/me`; reset-owner with right code lets the new password log in; cookie has HttpOnly and SameSite=Lax.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS. Step 5: Commit `feat: logins and users`.

### Task 5: Customers, orders, payments, activity log

**Files:**
- Create: `worker/routes/customers.ts`, `worker/routes/orders.ts`, `worker/activity.ts`
- Test: `test/customers.test.ts`, `test/orders.test.ts`

**Interfaces:**
- `logActivity(db, entry: { orderId; userId; kind; field?; oldValue?; newValue?; note? })` in `worker/activity.ts`.
- Customers (all require user): `GET /api/customers?q=` (q matches name case-insensitively OR, when q has ≥3 digits, `phone_digits LIKE %digits%`; excludes deleted), `POST /api/customers` `{ name, phone?, email?, address?, notes?, deceased?: [{ name, birth_date?, death_date?, cemetery_name?, cemetery_city?, cemetery_section_lot? }] }`, `GET /api/customers/:id` → customer + deceased + orders (number, status, total, balance), `PATCH /api/customers/:id` (fields + deceased add/edit/remove), `DELETE /api/customers/:id` (owner; soft), `POST /api/customers/:id/restore` (owner).
- Orders: `GET /api/orders?status=&q=` (q matches order number or customer name), `POST /api/orders` `{ customer_id, deceased_id?, order_date, salesperson_id, product_type, granite_color?, size?, design_notes?, total_cents, cemetery_approval }` → status `new`; number assigned by one D1 `batch` that upserts `order_counters` (`last_number = last_number + 1 ... RETURNING last_number`) for `yearInTimezone(order_date, shop.timezone)`. `GET /api/orders/:id` → order, customer, deceased, payments, attachments, activity (newest first), `balance_cents`. `PATCH /api/orders/:id` (any field incl. status, approval; one activity row per changed field with old→new labels), `DELETE` / `restore` (owner; soft).
- Payments: `POST /api/orders/:id/payments` `{ paid_on, amount_cents (>0), method, is_deposit }`, `POST /api/payments/:id/void`. Notes: `POST /api/orders/:id/notes` `{ note }`.
- Any status → any status allowed.

- [ ] Step 1: Tests: phone search finds `(555) 010-1234` with query `555.010.1234`; customer page lists their orders; create two orders in parallel (`Promise.all`) → numbers `YYYY-0001` and `YYYY-0002`; walk an order through all 9 statuses via PATCH → 9 status activity rows with labels; total $5,000, deposit $1,000, final $4,000 → `balance_cents === 0`; void the final → balance 400000 and a `payment_void` row; amount 0 → 400; staff DELETE order → 403; deleted order hidden from list, restorable by owner.
- [ ] Step 2: Run → FAIL. Step 3: Implement. Step 4: Run → PASS. Step 5: Commit `feat: customers and orders`.

### Task 6: Attachments

**First, check:** does enabling R2 on a Cloudflare account require a payment method on file, even within the free allowance? (Check Cloudflare docs.) If yes, store attachments in Workers KV instead (binding `FILES` as KV, values up to 25 MB, so cap uploads at 20 MB still fits) and update `wrangler.jsonc`, the spec's "Decided" section, and README. Record the finding in the commit message.

**Files:**
- Create: `worker/routes/attachments.ts`
- Test: `test/attachments.test.ts`

**Interfaces:**
- `POST /api/orders/:id/attachments` (multipart, field `file`; allow `image/*` and `application/pdf`; max 20 MB → 413 "File is over 20 MB"), stores at R2 key `orders/<orderId>/<uuid>-<safeFilename>`, logs activity. `GET /api/attachments/:id` streams it (requires user; correct content-type; `inline`). `DELETE /api/attachments/:id` (owner; soft).
- [ ] Steps 1–5: tests for upload/download round trip, wrong type 415, oversize 413, staff delete 403; implement; commit `feat: attachments`.

### Task 7: Dashboard data

**Files:**
- Create: `worker/routes/dashboard.ts`
- Test: `test/dashboard.test.ts`

**Interfaces:**
- `GET /api/dashboard` → `{ byStatus: { key, label, color, orders: OrderCard[] }[] (open statuses only), balanceDue: { orders: OrderCard[], totalCents }, awaitingProof: OrderCard[] }` where `OrderCard = { id, number, customerName, productType, status, balanceCents, orderDate }`. "Awaiting proof" = status `proof_sent`. Balance due = balance > 0, any status, not deleted.
- [ ] Steps 1–5: test against seeded fixtures (counts and total); implement; commit `feat: dashboard data`.

### Task 8: Backup and restore

**Files:**
- Create: `worker/routes/backup.ts`, `scripts/backup-local.mjs`
- Test: `test/backup.test.ts`

**Interfaces:**
- `GET /api/backup` (owner) → zip (use `fflate`, pure JS) named `monument-orders-backup-YYYY-MM-DD.zip` containing `data.json` (`{ format: 1, version, exportedAt, tables: {...all tables except sessions/login_attempts} }`) and `files/<r2_key>`. `POST /api/restore` (owner, multipart zip, requires `confirm: "REPLACE"` unless the shop has no orders and no customers) replaces all table data and files in one batch per table. `scripts/backup-local.mjs` copies `data/` to `backups/data-YYYY-MM-DD-HHMM/`.
- [ ] Steps 1–5: test backup → wipe → restore gives identical rows and file bytes; restore without confirm on a non-empty shop → 409; implement; commit `feat: backup and restore`.

### Task 9: Screens

**Files:**
- Create: `src/api.ts`, `src/styles.css`, `src/components/*`, `src/pages/Setup.tsx`, `Login.tsx`, `ForgotPassword.tsx`, `Dashboard.tsx`, `Customers.tsx`, `CustomerPage.tsx`, `CustomerForm.tsx`, `Orders.tsx`, `OrderPage.tsx`, `OrderForm.tsx`, `Users.tsx`, `Backup.tsx`
- Test: covered by Task 13 end-to-end

**Interfaces:**
- Consumes every route above. Routes: `/setup`, `/login`, `/forgot`, `/`, `/customers`, `/customers/new`, `/customers/:id`, `/orders`, `/orders/new?customer=`, `/orders/:id`, `/users` (owner), `/backup` (owner).
- Rules: on load, `GET /api/setup/status` → redirect to `/setup` if needed, else `/login` if `/api/me` 401. Mobile-first: one column under 700px, bottom-of-screen main buttons, 44px minimum tap targets, 16px+ body text, high contrast. Orders list has a status dropdown per row that saves on change. Order page shows money box (Total, Paid, Balance Due — green "Paid in full" at $0), payments list with void, attachments with image thumbnails (`<img>` at reduced size) and PDF links, activity log, add-note box. Dashboard: status board (columns on desktop, grouped list on phone), Balance Due list with total, Waiting on Proof Approval list, and a slot for the update notice (Task 12). Owner-only nav items hidden for staff. Shop name in header. Dates shown in shop timezone.
- No UI framework heavier than React + React Router; plain CSS.
- [ ] Step 1: Build pages. Step 2: `npm run typecheck && npm run lint && npm run build` pass. Step 3: Manually run `npm run dev`, click through setup → order → payments at 375px and 1280px widths, screenshot both. Step 4: Commit `feat: screens`.

### Task 10: Demo data

**Files:**
- Create: `scripts/seed.mjs`
- Test: `test/seed.test.ts`

**Interfaces:**
- `npm run seed` (local only; refuses with `--remote` unless `--yes-demo` is passed) creates a demo owner `owner@example.com` / `demo-password-123` (printed), one staff `staff@example.com`, 6 customers with "Sample" surnames and 555-01xx numbers, ~10 orders across all statuses, mixed payments including one paid in full and two with balance due, and at least one order in Proof Sent. Seeding refuses if users already exist.
- [ ] Steps: test that seed data hits every status and dashboard lists are non-empty; implement; commit `feat: demo data`.

### Task 11: Shop documents

**Files:**
- Create: `README.md`, `docs/SETUP-YOUR-STACK.md`, `AGENTS.md`, `CLAUDE.md` (single line `@AGENTS.md`), `docs/screenshots/*.png`

**Interfaces:**
- `README.md` sections in order: what it is (screenshot), Put it online (Deploy to Cloudflare button URL `https://deploy.workers.cloudflare.com/?url=https://github.com/<owner>/monument-orders`; setup code explained), Run it on one shop computer (Windows and Mac: install Node LTS, download ZIP or clone, `npm install`, `npm start`, find the PC's address, open from phones), First login, Backups and restoring, Updates (automatic; how to turn off; manual run), Changing the status list (edit `shared/statuses.ts` on GitHub → commit → redeploys; never delete a key that orders use, rename its label instead), Forgot the Owner password, Custom domain, Moving from local to cloud, Made by snickurz.com. Plain language; every technical word explained once.
- `docs/SETUP-YOUR-STACK.md`: GitHub account → Cloudflare account → Deploy button → first login → (optional) install Claude Code and use it in the shop's copy, with 5 example requests ("Add a status called Lettering after Proof Approved", "Add a vase color field to orders", ...), and a note that `AGENTS.md` tells Claude the rules.
- `AGENTS.md`: stack, scripts, folder map, rules (no Docker, migrations never lose data, money in cents, shop language, run `npm test && npm run typecheck && npm run lint` before finishing).
- [ ] Step 1: Write docs. Step 2: Follow the local-install section literally in a fresh clone and fix anything that doesn't work. Step 3: Commit `docs: readme and setup guide`.

### Task 12: Deploy and automatic updates

**Files:**
- Create: `scripts/deploy.mjs`, `scripts/update-local.mjs`, `.github/workflows/auto-update.yml`, `worker/routes/version.ts`, `src/components/UpdateNotice.tsx`
- Test: `test/version.test.ts`

**Interfaces:**
- `npm run deploy` → `scripts/deploy.mjs`: build; if remote DB has tables, record a D1 time-travel bookmark (`wrangler d1 time-travel info DB --json`) and print it; `wrangler d1 migrations apply DB --remote`; `wrangler deploy`. This is the deploy command the Deploy to Cloudflare button and Workers Builds use (set `deploy` in package.json; document in README).
- **First, check** (Cloudflare docs; record findings in `docs/notes/deploy-button.md`): (a) does the Deploy to Cloudflare button create the shop's repo with the original's git history, or a fresh copy? (b) does it write resource IDs into the copy's `wrangler.jsonc`? (c) which command does it run to deploy? Design the workflow from the answers:
  - If history is shared: merge the release tag as below.
  - If not (likely): **overlay** instead — download the release tarball, copy it over the repo except a protected list (`wrangler.jsonc` if the button writes IDs into it, `shared/statuses.ts`, `.dev.vars*`), then commit.
  - Either way, never touch `.github/workflows/*` (the default `GITHUB_TOKEN` cannot push workflow-file changes); if the release changes a workflow, open an issue telling the owner to copy it by hand.
- `.github/workflows/auto-update.yml`: `schedule: cron "17 9 * * *"` + `workflow_dispatch`; skips when the repo is the original (`github.repository` equals the `repo` value in `version.json`) or when repo variable `AUTO_UPDATE` is `off`; fetches latest release tag from the original repo; if newer than `version.json`, merges the tag (`git merge --no-edit`); on conflict aborts and opens an issue titled "Update needs attention" and exits non-zero; on success pushes to the default branch (Cloudflare redeploys). `wrangler.jsonc` per-shop values: keep database/bucket names stable and do not commit IDs (Wrangler auto-provisions by name), so merges don't touch them.
- `GET /api/version` (owner) → `{ current, latest, latestNotes, updateAvailable }` from `https://api.github.com/repos/${version.json repo}/releases/latest`, cached in D1 table `kv` (add migration) for 24 h; failures return `latest: null` silently.
- `UpdateNotice` on the dashboard (owner only): "New version X available" with notes and link to the repo's Actions tab, or "Updated to X" once after a version change.
- `npm run update` → `scripts/update-local.mjs`: runs `backup:local`, `git fetch --tags`, checks out latest release tag, `npm install`, applies local migrations, prints "Restart with npm start".
- [ ] Steps: test `/api/version` with mocked fetch (newer, same, network error); implement; validate workflow YAML with `npx action-validator` or equivalent; commit `feat: deploy and automatic updates`.

### Task 13: End-to-end "done when" run and final checks

**Files:**
- Create: `e2e/done-when.spec.ts`, `playwright.config.ts`

**Interfaces:**
- Playwright starts `npm start` in a temp copy of the project with no `.dev.vars`, so the first-run setup-code path is exercised.
- [ ] Step 1: Test: setup with the code `npm start` printed (read from `.dev.vars` written on first run; no env override) → owner logged in; add customer with deceased and cemetery; create order; move through all 9 statuses from the orders-list dropdown and the order page; record $1,000 deposit and final payment for the rest; see "Paid in full" and $0.00; add staff; log in as staff; `/users` not in nav and direct visit shows "Only the owner can manage users"; phone viewport 375px run of the dashboard has no horizontal scroll.
- [ ] Step 2: Time a fresh local install (`git clone` → `npm install` → `npm start` → logged in) and record the time in the PR. Must be under 5 minutes.
- [ ] Step 3: Run everything: `npm test`, `npm run test:e2e`, `npm run typecheck`, `npm run lint`, `npm run build`, dry-run deploy size check. Record exact results.
- [ ] Step 4: Grep the repo for `docker`, `Docker`, the owner's other business and product names, `prisma`, `next` (as a dependency) → none (except "next" in ordinary words).
- [ ] Step 5: Commit `test: end-to-end done-when run`.

**Deferred until Nick provides access (not part of the autonomous run):** pushing to GitHub, the throwaway cloud test deploy to Nick's Cloudflare account (repeat the PBKDF2 timing there; `wrangler dev` doesn't enforce the free plan's CPU limit), and testing the Deploy button after the repo is public.

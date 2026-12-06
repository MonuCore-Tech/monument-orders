# Monument Orders: design

Date: 2026-12-06. Owner: Nick Kurz. Builder: Claude Code (on Forge).

## Intent

A free, open-source order tracker for one small monument (headstone) shop.
Nick will give it away on snickurz.com. Strangers will install it themselves,
so the install and the README matter as much as the app does.

The shop uses it in a web browser: front desk PC, office, phones in the yard.
The main install is a cloud one on the shop's own free Cloudflare account,
reachable from anywhere. A local install on one shop PC is also supported, from
the same code.

## Goals

- A non-technical shop owner goes from "never heard of it" to logged in as
  Owner in under 5 minutes (cloud: Deploy button; local: Node + one command).
- Track customers, the deceased person they're ordering for, and the
  cemetery.
- Move an order through every status, record deposit and final payment,
  and watch the balance reach $0.
- See at a glance what's open, what's owed, and what's waiting on proof
  approval.
- Speak shop language ("Proof Sent", "Ready to Set", "Balance Due"), never
  software language ("entity", "record", "sync").

## Non-goals

- Multiple shops in one install (tenants), sign-up pages, subscriptions,
  billing, taking card payments.
- Emailing or texting customers.
- Pricing, quoting or design tools.
- Integration with any other product.

## Anti-goals (failure even if it technically works)

- An install that needs Docker, a paid service, or more than one account
  beyond GitHub + Cloudflare.
- An install that needs the owner to paste secrets or keys between services.
- Losing a shop's data on a redeploy or update.
- Any third-party brand or product name in the public repo (the owner's
  other businesses and products, competitor software). A link to snickurz.com in the README is
  fine.

## Constraints

- Public GitHub repo, MIT license. Created private; Nick flips it public.
- No Docker anywhere: not in code, docs, or suggestions.
- Must run on Cloudflare's free plan for a shop this size.
- Must also run on Windows and macOS for the local option.
- Demo data must be clearly fake (e.g. "Sample Family", 555 phone numbers).

## Approaches considered

1. **Cloudflare: React (Vite) + Hono API on Workers + D1 (SQLite) + R2.
   Chosen by Nick.** (Originally Next.js; dropped because it doesn't fit the
   free plan's size cap.)
   One codebase. Cloud: Deploy to Cloudflare button sets up the app,
   database and file storage on the shop's free account. Local: the same app
   runs with the database as a local SQLite file. No Docker.
2. **Supabase + Vercel.** Strong in the cloud, but two accounts plus key
   copying. Supabase's local mode requires Docker, so a local option would
   need a second database setup. Rejected.
3. **Single SQLite file on a paid host (Railway/Render).** Simple, but costs
   $5 to $7 a month and isn't Nick's stack. Rejected.

## Decided

**Stack (Nick, 2026-12-06: switch off Next.js to stay on the free plan).**
Next.js on Workers usually exceeds the free plan's 3 MB app-size cap, so:
a React single-page app built with Vite (TypeScript), served as Workers
static assets (free, doesn't count toward the size cap), plus a small API
in the same Worker using Hono. Drizzle ORM on D1 (SQLite dialect). Files in
Workers KV (see "Attachment storage" below). One Worker, one deploy, via the Cloudflare Vite plugin. Styling is the
builder's choice. No Next.js, no Prisma.

**Attachment storage (builder, 2026-12-06, from the Task 6 check).** R2 needs
a separate "checkout flow" to subscribe, which can ask for a payment card even
on the free tier. That breaks "no paid service, no extra steps", so
attachments are stored in Workers KV (25 MiB per file, 1,000 writes a day
free; uploads stay capped at 20 MB). Findings in `docs/notes/storage.md`.
Wherever this spec says R2 for attachments, read KV.

**Cloud install.** "Deploy to Cloudflare" button in the README. It copies the
repo into the shop's GitHub account (a standalone copy, not a fork), creates
the Worker, D1 database and R2 bucket, and connects automatic deploys. The
deploy script itself runs `wrangler d1 migrations apply --remote` before
publishing.

**Automatic updates (Nick, 2026-12-06).** New versions are published as
tagged GitHub releases on the original repo (only releases, never every
change on main). Each shop's copy includes a GitHub Action, "Auto update",
that runs once a day: if a newer release exists, it merges it into the
shop's copy, and Cloudflare redeploys. Owners can also run it by hand from
the Actions tab, and can turn auto updates off (README explains).
- Before migrations run on deploy, the deploy script records a D1
  point-in-time restore bookmark and prints it, so any bad update can be
  rolled back.
- The app checks the original repo's latest release (cached, at most once
  a day) and shows the Owner a small "New version available / Updated to
  vX.Y" note on the dashboard with release notes. This also covers the case
  where GitHub pauses scheduled Actions after 60 days without repo
  activity: the note links to the Actions tab to run it by hand.
- Local installs: the same note appears; `npm run update` pulls the latest
  release, installs, migrates and restarts. Local installs take a backup of
  `data/` first.
- Shop-specific settings (database binding IDs, edited status list) must
  survive the merge: keep per-shop values out of files the original repo
  changes, or have the workflow preserve them. If the merge conflicts, the
  Action stops without deploying and the dashboard note says "update needs
  attention" with a README link.
- Data safety rule for every migration: no table rebuild that drops data;
  any generated migration that recreates a table must copy rows across, and
  a test applies all migrations to a seeded database and checks row counts
  survive.

**Local install.** Install Node.js LTS, download the repo, then
`npm install` then `npm start`. It runs on Cloudflare's own local runtime
(the same code as the cloud), listening on the shop network so other devices
on the shop Wi-Fi can open `http://<pc-name-or-ip>:<port>`. The README says
how to find that address. All local data (database and uploads) persists to
one `data/` folder in the project. The README presents cloud as the
recommended install and local as fine for a single shop that wants to keep
everything in the building, with a "move from local to cloud" section using
the backup file.

**Backup (builder's call, from review).** An Owner-only "Download backup"
button in the app produces one dated file with all shop data (customers,
orders, payments, log, users without passwords optional) plus attachments,
as a zip. "Restore from backup" (Owner only, empty shop or explicit
confirm) loads it back, which is also how a shop moves local → cloud.
The README also mentions Cloudflare's built-in point-in-time restore for
D1, and for local installs, copying the `data/` folder.

**First run.** If no users exist, every page sends you to "Set up your shop":
setup code, shop name, shop timezone (pre-filled from the browser), Owner
name, email, password. After that, that page is gone for good.

**Setup code (builder's call, from review).** So a stranger can't claim a
freshly deployed shop, the Deploy to Cloudflare screen asks the owner to type
a setup code of their choosing (a Worker secret, prompted from
`.dev.vars.example`). First-run setup requires it. The same code is how an
Owner who forgot their password resets it ("Forgot password?" → setup code →
new password). Local installs set it in a local file during `npm start` first
run. No copying keys between services.

**Timezone (builder's call).** Order dates and the yearly order-number reset
use the shop's timezone, not the server's (Workers run in UTC).

**Users and roles.** Email + password. Passwords hashed with PBKDF2 via Web
Crypto (works on Workers). Session cookie: HttpOnly, SameSite=Lax, Secure
when served over HTTPS. Lock out an email for 15 minutes after 10 wrong tries.
Roles: Owner and Staff. Owner can add staff, reset a staff password, and
disable or re-enable staff. Disabled users can't log in. Staff cannot reach the
Users screen or its actions; the server checks this, not just the menu.
No email-based password reset (no email service); Owner resets staff
passwords, and the setup code resets the Owner's.

**Password hashing (builder's call, from review).** Workers' Web Crypto caps
PBKDF2 at 100,000 iterations and the free plan allows little processing time
per request. Use PBKDF2-SHA256 with a per-user random salt and the highest
iteration count that stays inside the plan's limit (measure it), store the
count with each hash so it can be raised later, and rely on the lockout for
guessing attacks.

**Corrections and deletes (builder's call).** Anyone can edit an order,
customer or payment; every edit lands in the activity log with old → new.
Payments are voided, not deleted (shown struck through, excluded from the
balance). Only the Owner can delete a customer, order or attachment, and
deletes are soft (hidden, kept in the database, restorable by the Owner).

**Customers.** Name, phone, email, mailing address, notes. One or more
deceased: name, birth date, death date (both optional). Cemetery: name, city,
section/lot. Cemetery is stored per deceased person, since family members may
rest in different cemeteries. Search by name or phone; phone search compares
digits only, so "(555) 123-4567", "555.123.4567" and "5551234567" all match.
Customer page lists all their orders.

**Orders.**
- Order number auto-assigned as `YYYY-NNNN`, restarting at 0001 each year,
  never reused.
- Customer, which deceased person (optional), order date, salesperson (a user).
- Product type: Upright, Slant, Flat marker, Bevel, Bench, Vase,
  Final date / Inscription, Other.
- Granite color, size (free text like `3-0 x 0-8 x 2-0`), inscription and
  design notes.
- Status: New, Design, Proof Sent, Proof Approved, Stone Ordered,
  In Production, Ready to Set, Installed, Complete. Editable straight from the
  orders list (dropdown) and on the order page. Any status can move to any
  other (shops skip and back up steps).
- Cemetery approval: Not Needed / Pending / Approved.
- Money: total price, payments (date, amount, method: Cash, Check, Card,
  Other). The deposit is simply a payment marked "Deposit". Balance due =
  total − sum of payments. Money stored as whole cents. Overpayment shows as
  a credit, not an error.
- Attachments: proof images, photos, signed forms (images and PDFs, up to
  20 MB each), stored in R2 (or local folder). Image thumbnails on the order
  page.
- Activity log on each order, newest first: dated entries for every change
  (status, price, payment, approval, attachment, field edits) with who did it
  and old → new value. Staff can also add free-text notes to the log.

**Status list.** Defined in one config file in the code (with its order and
colors). The README explains how to edit it, including editing on GitHub for
cloud installs (edit file → commit → auto redeploy). Renaming a status must
not orphan existing orders: statuses are stored by a stable key, shown by
label.

**Screens.**
- Dashboard: open orders by status (board on desktop, grouped list on
  phone), orders with a balance due (with totals), orders waiting on proof
  approval (status "Proof Sent").
- Customers list (with search) and customer page.
- Orders list (filter by status, search by customer or order number) and
  order page.
- Users (Owner only).
- Mobile-first, plain, large tap targets, readable in a sunny yard.

**Seed data.** `npm run seed` loads a handful of clearly fake customers and
orders spread across statuses, with payments. Never runs automatically on a
cloud install. A demo Owner login is printed by the seed script.

**Docs in the repo.**
- `README.md`: what it is (with a screenshot), cloud install, local install,
  backup and restore, updating, changing the status list, forgotten Owner
  password, putting a custom domain on it.
- `docs/SETUP-YOUR-STACK.md`: step-by-step for a non-technical owner: make a
  GitHub account, make a Cloudflare account, press Deploy, and (optional)
  install Claude Code to make changes in plain English ("add a status called
  Lettering", "add a field for vase color"), with a few example requests.
- `AGENTS.md` (with `CLAUDE.md` pointing to it): how the project is built,
  so a shop owner's Claude Code knows the rules (never drop data in
  migrations, keep shop language, run the tests).
- `LICENSE` (MIT).

**Quality bar.** Type check, lint and tests pass. Tests cover: balance math,
order numbering (including year rollover), phone-digit search, role checks
(Staff blocked from Users), first-run setup only once, and one end-to-end
run of the "done when" path below.

## Testing the cloud install

The Deploy button only works from a public repo, and the repo starts private.
Before Nick flips it public, the builder tests the cloud path by deploying
a throwaway copy to Nick's Cloudflare account (free plan) with Wrangler, runs
the "done when" path against it, then deletes the test Worker, database and
bucket. The Deploy button itself is tested right after the repo goes public.

## Done when

1. Fresh cloud install to logged-in Owner in under 5 minutes, and the same
   for local.
2. Add a customer, create an order, move it through every status, record a
   deposit and a final payment, and see the balance hit $0.
3. Staff can't manage users.
4. README covers install, backup, and changing the status list.

## Left to the builder

Styling approach, page layout details, component structure, exact backup
file format, port number, test tooling. Thumbnails: browser shows the
original image at reduced size (image libraries like sharp don't run on
Workers).

# AGENTS.md: how Monument Orders is built

Read this before changing anything. The people using this app run a monument
(headstone) shop and are usually not programmers. They'll describe changes in
plain English.

## Stack

- **One Cloudflare Worker** serves everything (fits the free plan).
- **Front end:** React 19 + React Router, built with Vite, plain CSS
  (`src/styles.css`). Served as static assets. No UI framework.
- **API:** Hono under `/api/*` (`worker/`).
- **Database:** Cloudflare D1 (SQLite). Tables are defined with Drizzle
  (`worker/db/schema.ts`); migration files are in `drizzle/`. Queries are
  plain SQL through the D1 binding (`c.env.DB`), kept short and readable.
- **Files (proofs, photos, forms):** Workers KV, binding `FILES`
  (`docs/notes/storage.md` explains why not R2). Max 20 MB per file.
- **Tests:** Vitest running inside the Workers runtime (`test/`), Playwright
  for the end-to-end run (`e2e/`).
- **Local install:** the same Worker on Cloudflare's local runtime
  (`npm start`), data in `data/`.
- No Docker anywhere (code, docs, suggestions). No Next.js, no Prisma.

## Scripts

| Command | What it does |
| --- | --- |
| `npm start` | Local install: setup code on first run, build, migrate `data/`, serve on the LAN at port 8787 |
| `npm run dev` | Development server with hot reload (`vite dev`) |
| `npm test` | All API/unit tests (Workers runtime) |
| `npm run test:e2e` | End-to-end "done when" run against a fresh `npm start` (needs `npx playwright install chromium` once) |
| `npm run typecheck` / `npm run lint` | TypeScript and ESLint |
| `npm run build` / `npm run size` | Build; print Worker size (free plan limit 3 MB gzip) |
| `npm run deploy` | What Cloudflare runs: build, D1 restore point, migrations, deploy |
| `npm run seed` | Fake demo data into an empty local shop |
| `npm run backup:local` | Copy `data/` to `backups/` |
| `npm run update` | Local installs: back up, bring in the newest release, migrate |
| `npm run db:generate` | Make a migration from `worker/db/schema.ts` |

## Folder map

- `shared/`: rules used by both browser and server. `statuses.ts` (THE
  status list), `money.ts`, `phone.ts`, `orderNumber.ts`, `labels.ts`
  (product types, approvals, payment methods), `backup.ts` (backup file format).
- `worker/`: API. `index.ts` mounts routes; `routes/*.ts`; `auth/`
  (passwords, sessions, lockout); `middleware.ts` (login/owner checks);
  `activity.ts` (order log).
- `src/`: web pages (`pages/`), shared bits (`components/`), API client (`api.ts`).
- `drizzle/`: migrations, applied by Wrangler in order. Never edit an old one.
- `scripts/`: start, seed, deploy, backup, update helpers.
- `test/`, `e2e/`: tests. `docs/`: guides, notes, screenshots.

## Rules

1. **Never lose a shop's data.** Change tables only by editing
   `worker/db/schema.ts` and running `npm run db:generate`. Read the new SQL in
   `drizzle/`. If it rebuilds a table (`DROP TABLE`), it must copy every row
   across first (`INSERT INTO new SELECT ... FROM old`). `test/migrations.test.ts`
   checks every migration keeps every row. Never edit or delete an existing
   migration file. Prefer adding nullable columns.
2. **Statuses are stored by key, shown by label.** Rename a status by changing
   its `label` in `shared/statuses.ts`; never change a key orders use.
3. **Money is whole cents (integers).** Never floats. Use `shared/money.ts`.
4. **Shop language in everything people see:** "Balance Due", "Proof Sent",
   "Ready to Set", "order", "customer", "payment". Never "record", "entity",
   "sync", "CRUD" or error codes.
5. **The server enforces roles.** Owner-only things use `requireOwner` in the
   route, not just a hidden menu item. Staff can't manage users, delete,
   restore, back up or restore.
6. **Every change to an order lands in its activity log** with old → new
   (`worker/activity.ts`). Payments are voided, never deleted. Deletes of
   customers, orders and files are soft (`deleted_at`) and restorable.
7. **Stay inside the free plan:** small Worker bundle (`npm run size`), little
   work per request, no heavy server libraries (no image processing on the
   server).
8. **Keep `wrangler.jsonc` stable.** The Deploy button writes the shop's
   database IDs into it, so a shop's copy always differs from the original.
   If a release changes it, every shop's automatic update stops with
   "Update needs attention". Change it only when there's no other way.
9. **No third-party brand names** in the repo. Demo data stays clearly fake
   ("Sample" names, 555-01xx phones, example.com emails).
10. **Before finishing, run:** `npm test && npm run typecheck && npm run lint`
    (and `npm run test:e2e` for UI changes). All must pass.

## Notes

- Adding npm packages: Node 22's npm (v10) can crash resolving this project's
  test packages from scratch. Installing from the existing `package-lock.json`
  works. To change dependencies, use `npx npm@11 install <pkg>` so the lockfile
  is resolved, then confirm plain `npm install` still works.
- Passwords: PBKDF2-SHA256, iterations in `worker/auth/password.ts`
  (25,000, sized to fit the free plan's ~10 ms CPU limit; 100,000 is the Workers
  maximum but measured 20-32 ms per login). Each hash stores its own count; logins
  upgrade weaker hashes and never weaken stronger ones.
